import {
  languageCodeSchema,
  languagePairSchema,
  micProcessingSchema,
  type SessionLanguagePair,
} from '@chatofy/types';
import { parseCallPair, startPairOf } from '../src/call-language-pair';
import { OPTIONS_PAGE, openExtensionPage } from '../src/extension-page-tab';
import { forContext, type OverlayState } from '../src/messages';
import { MicrophonePatchRegistry, type PatchScript } from '../src/microphone-patch-registry';
import { OFFSCREEN_PATH, OffscreenHost } from '../src/offscreen-host';
import { isExtensionPageSender } from '../src/extension-page-sender';
import { answerOffscreenRequest } from '../src/offscreen-request-handler';
import { OverlayPublisher } from '../src/overlay-publisher';
import { recordSyncedFields, sendPendingPreferences } from '../src/preferences-store';
import {
  loadSettings,
  recordingNoticeSeen,
  saveSettings,
  watchRecordingNoticeSeen,
  WEB_BASE_URL,
} from '../src/settings';
import { completeWebSignIn, openWebSignIn, webSignInCodeOf } from '../src/web-sign-in';
import { isOverlaySender, rebroadcastOverlays, refuseSignedOutStart } from '../src/overlay-sign-in';
import { loadAccessToken, onSignedInChanged } from '../src/token-storage';
import {
  DEFAULT_SITE_ENABLEMENT,
  loadSiteEnablement,
  runsOn,
  watchSiteEnablement,
  type SiteEnablement,
} from '../src/site-enablement';
import {
  MEETING_URL_PATTERNS,
  enabledMeetingPatterns,
  meetingSiteOf,
  supportOf,
} from '../src/supported-meeting-url';
import { fetchAccountLocale } from '../src/account-locale';
import { followLocale, loadLocale } from '../src/stored-locale';
import { applyLocale, locale, t } from '../src/i18n';
import { isSettingsSection } from '../src/pages/settings-sections';
import { listVoiceCatalog } from '../src/voice-catalog';
import {
  createWorkerCaptureStartRoutes,
  type WorkerCaptureStartRoutes,
} from '../src/worker-capture-start-routes';
import { createWorkerVoiceChange } from '../src/worker-voice-change';
import { loadSetupProgress, missingRequiredStep, openWelcome } from '../src/setup-progress';
import { noticeAdmitsStart, unreadNoticeMessage } from '../src/recording-notice-refusal';
import { startFailureTarget } from '../src/start-failure-target';
import { runCaptureStart } from '../src/capture-start-sequence';
import { readerMessage } from '../src/reader-facing-error';
import { RelayFailureReporter } from '../src/relay-failure-reporter';
import { readRoomPair, rememberRoomPair } from '../src/room-language-memory';
import {
  microphonePermission,
  openMicrophonePermissionPage,
  watchMicrophonePermission,
} from '../src/microphone-permission';

/**
 * The service worker: mints the capture stream id, owns the offscreen document, and
 * relays state to the overlay.
 *
 * It is split this way because MV3 leaves no choice about any of it. Only an
 * extension context can call `tabCapture.getMediaStreamId`, and only a document can
 * hold an `AudioContext` — a service worker cannot, and is killed when idle
 * regardless. So the id is minted here and the audio graph lives in the offscreen
 * document, with this worker as the only thing that can create one.
 *
 * The state that has rules attached lives in `../src/` — the overlay's contents,
 * the offscreen document's lifecycle, and the microphone patch — because
 * `entrypoints/` is not covered by the unit suite and those rules are exactly the
 * ones that fail silently. This file is the wiring: it supplies the real Chrome
 * APIs and decides the order things happen in.
 *
 * No state is kept in module scope beyond what is cheap to rebuild. The worker is
 * terminated whenever Chrome feels like it, and anything important is either in the
 * offscreen document, which stays alive while it holds audio, or in
 * `chrome.storage`.
 */

/** The keyboard shortcut that toggles capture, and the menu item that does the same. */
const TOGGLE_COMMAND = 'toggle-capture';
const TOGGLE_MENU_ID = 'chatofy-toggle-capture';

/**
 * The page-world patch, registered only while the outbound leg is on.
 *
 * Not in the manifest, deliberately — see `entrypoints/inject.content/index.ts`.
 * WXT builds it under `content-scripts/`; `registration: 'runtime'` keeps it out
 * of the manifest and still emits the file. The id is ours to choose and has to
 * survive worker restarts, because registrations persist and re-registering an
 * existing id throws.
 */
const PATCH_SCRIPT_ID = 'chatofy-microphone-patch';

const OUTBOUND_SCRIPTS: PatchScript[] = [
  {
    id: PATCH_SCRIPT_ID,
    js: ['content-scripts/inject.js'],
    matches: [...MEETING_URL_PATTERNS],
    world: 'MAIN',
    // Before the page's own code can call `getUserMedia`.
    runAt: 'document_start',
    persistAcrossSessions: true,
  },
];

/**
 * Remembered across worker restarts, because Chrome ends this worker whenever it
 * likes and the alternative is telling the user to reload a page that is already
 * patched — an instruction that costs them the `activeTab` grant and therefore
 * their capture.
 */
const PATCHED_TABS_KEY = 'chatofy.patchedTabs';

/**
 * The tab being captured, remembered the same way and for a harder reason.
 *
 * Every frame of the user's translated speech is relayed through this worker to
 * that tab. Chrome ends the worker after ~30s idle, which two people listening to
 * each other reach constantly, and a restarted worker with no `activeTabId` drops
 * every frame from then on — silently, with the overlay still reporting the
 * translation as reaching the meeting.
 */
const ACTIVE_TAB_KEY = 'chatofy.activeTabId';

/**
 * The pair the running capture was started on, remembered the same way.
 *
 * A call runs on its room's pair, not necessarily the account's
 * (`src/call-language-pair.ts`), and every reopen — the outbound switch, a mic
 * processing change — has to come back on that pair. A worker that restarted
 * mid-call and forgot it would reopen the call on the account's default.
 */
const CAPTURE_PAIR_KEY = 'chatofy.capturePair';

/**
 * How long a `query` waits for the offscreen document to say what it is doing.
 *
 * Only ever spent right after a worker restart. Long enough for one runtime
 * round trip, short enough that a document which never answers does not leave a
 * meeting page with no overlay at all.
 */
const QUERY_ANSWER_TIMEOUT_MS = 2000;

let activeTabId: number | null = null;

/** Set when a capture is handed its settings, cleared when it stops. */
let capturePair: SessionLanguagePair | undefined;

function setCapturePair(pair: SessionLanguagePair | undefined): void {
  capturePair = pair;
  const write =
    pair === undefined
      ? chrome.storage.session.remove(CAPTURE_PAIR_KEY)
      : chrome.storage.session.set({ [CAPTURE_PAIR_KEY]: pair });
  void write.catch((error: unknown) =>
    console.warn('[chatofy] could not record the pair this call runs on', error),
  );
}

/**
 * Which platforms Chatofy is allowed to act on.
 *
 * Held in module scope and refreshed from storage on every worker start, because
 * `toggleCaptureFor` is reached from a keyboard shortcut and cannot afford to be
 * async before it decides. It starts permissive: a worker that has not finished
 * reading yet behaves as it did before the preference existed, which is a capture
 * the user asked for going ahead rather than being dropped without explanation.
 */
let enablement: SiteEnablement = DEFAULT_SITE_ENABLEMENT;

const patch = new MicrophonePatchRegistry(
  {
    /**
     * Ask Chrome, not the page, whether a tab carries the patch.
     *
     * The earlier design had the page world report in over a `MessagePort` handed
     * across `window` at `document_start`, on the reasoning that no page script had
     * run yet. The end-to-end harness disproved it — a script in the page's `<head>`
     * both sees that message and receives the port — so any claim arriving that way
     * is forgeable, and a forged "patched" would have the overlay telling the user
     * their speech was reaching the meeting while it went nowhere.
     *
     * `executeScript` returns through Chrome. The page can still lie about the
     * property being present, but it gains nothing by it: the answer only decides
     * what the overlay says, and a page that wanted the user misinformed could
     * simply not run the patch.
     */
    probe: async (tabId) => {
      try {
        const [probe] = await chrome.scripting.executeScript({
          target: { tabId },
          world: 'MAIN',
          func: () => Object.prototype.hasOwnProperty.call(navigator.mediaDevices, 'getUserMedia'),
        });
        return probe?.result === true;
      } catch {
        // A tab that navigated away, or one outside the host permissions. Neither is
        // patched, and neither is worth reporting as a failure.
        return false;
      }
    },
    // Deliberately not caught. "Could not find out" is a different state from
    // "nothing is registered", and treating them alike takes the register branch
    // and throws a duplicate id — a failure that would then be reported as though
    // the page could not be patched.
    getRegistered: (ids) => chrome.scripting.getRegisteredContentScripts({ ids }),
    register: (scripts) =>
      chrome.scripting.registerContentScripts(
        scripts as unknown as chrome.scripting.RegisteredContentScript[],
      ),
    unregister: (ids) => chrome.scripting.unregisterContentScripts({ ids }),
    persist: (tabIds) => chrome.storage.session.set({ [PATCHED_TABS_KEY]: tabIds }),
    restore: async () => {
      const stored = await chrome.storage.session.get([PATCHED_TABS_KEY]);
      const tabs = stored[PATCHED_TABS_KEY];
      return Array.isArray(tabs) ? (tabs as number[]) : [];
    },
  },
  OUTBOUND_SCRIPTS,
);

const offscreen = new OffscreenHost({
  hasDocument: async () => {
    // `getContexts` is the only reliable answer. Creating one unconditionally throws
    // when it already exists, and catching that error is indistinguishable from a real
    // failure to create it.
    const contexts = await chrome.runtime.getContexts({
      contextTypes: ['OFFSCREEN_DOCUMENT'],
    });
    return contexts.length > 0;
  },
  createDocument: (url) =>
    chrome.offscreen.createDocument({
      url,
      // Both, and both are needed. USER_MEDIA covers the captured tab stream and the
      // echo microphone; AUDIO_PLAYBACK covers playing the original back and speaking
      // the translation.
      reasons: ['USER_MEDIA', 'AUDIO_PLAYBACK'],
      justification:
        'Captures the meeting tab, plays the original back, and speaks the translation.',
    }),
  closeDocument: () => chrome.offscreen.closeDocument(),
  send: async (message) => {
    await chrome.runtime.sendMessage(message);
  },
});

const publisher = new OverlayPublisher({
  render: (tabId, state) => {
    void chrome.tabs
      .sendMessage(tabId, { to: 'content', type: 'render', state })
      // A tab that navigated away, or one on a page the content script does not match,
      // has no listener. That is normal and not worth reporting.
      .catch(() => undefined);
  },
  // The item does not exist until `onInstalled` has run once, and updating a missing
  // one rejects — harmless, and not worth reporting.
  refreshMenuTitle: () => void refreshMenuTitle().catch(() => undefined),
  patchedFor: (tabId) => (tabId === null ? undefined : patch.has(tabId)),
});

/** Send a render straight to one tab, bypassing the published state. */
function renderTo(tabId: number, state: OverlayState): void {
  void chrome.tabs
    .sendMessage(tabId, { to: 'content', type: 'render', state })
    .catch(() => undefined);
}

/** Re-ask whether a tab carries the patch, and republish if the answer moved. */
async function refreshPatched(tabId: number): Promise<void> {
  if ((await patch.refresh(tabId)) && tabId === activeTabId) publisher.republish();
}

function setActiveTab(tabId: number | null): void {
  activeTabId = tabId;
  publisher.setTarget(tabId);
}

/**
 * The shortcut Chrome actually assigned, or `undefined` when it assigned none.
 *
 * Read once and passed to the overlay, which is the only surface that can tell
 * someone in a toolbar-less call window how to start. Printing the suggested key
 * instead would be a lie whenever it collided with something else or the user
 * rebound it at chrome://extensions/shortcuts.
 */
let shortcutHint: string | undefined;

/** What the overlay's selects should show, refreshed whenever storage changes. */
let settingsHint: OverlayState['settings'];

/**
 * Whether a session is stored: the overlay offers Start when it is and Sign in
 * when it is not. Undefined until the first read, which the overlay shows as
 * signed in — the behaviour before it knew.
 */
let signedInHint: boolean | undefined;

function setSignedIn(signedIn: boolean): void {
  signedInHint = signedIn;
  publisher.setSignedIn(signedIn);
}

/**
 * Whether Chrome has granted this extension the microphone, as last read here.
 * The overlay shows it beside the reader's own leg; it cannot ask, because a
 * content script's `navigator.permissions` answers for the meeting's origin.
 */
let microphoneHint: PermissionState | undefined;

function setMicrophone(state: PermissionState | undefined): void {
  if (state === microphoneHint) return;
  microphoneHint = state;
  publisher.setMicrophone(state);
  void rebroadcastOverlays({
    meetingTabIds,
    capturedTabId: activeTabId,
    republish: () => publisher.republish(),
    render: renderTo,
    idleState: idleOverlayState,
  }).catch(() => undefined);
}

/**
 * Settles once the first read of `signedInHint` has, so a `query` waits on it and
 * its answer is not a guess. Assigned when the worker starts: nothing that calls
 * Chrome may run at module scope, which WXT also evaluates at build time.
 */
let signedInKnown: Promise<void> = Promise.resolve();

/**
 * Settles once the stored interface language is applied. Every path that puts
 * words in front of the reader — a refusal, a failure line, the menu title, the
 * language a capture starts in — waits on it, so a worker woken by a shortcut
 * does not answer in the browser's language for the one event that woke it.
 * Assigned at start, like `signedInKnown`, and never rejects.
 */
let localeReady: Promise<unknown> = Promise.resolve();

/** What an overlay on a tab nobody is capturing shows. */
function idleOverlayState(): OverlayState {
  return {
    ...OverlayPublisher.blank(),
    shortcut: shortcutHint,
    settings: settingsHint,
    signedIn: signedInHint,
    ...(microphoneHint === undefined ? {} : { microphone: microphoneHint }),
  };
}

/** Every open meeting tab. The host permissions are what let this match by URL. */
async function meetingTabIds(): Promise<number[]> {
  const tabs = await chrome.tabs.query({ url: [...MEETING_URL_PATTERNS] });
  return tabs.flatMap((tab) => (tab.id === undefined ? [] : [tab.id]));
}

/**
 * After a change was recorded locally (cache and pending slot, no network):
 * save it to the account alongside, and put it into effect.
 *
 * Recorded first so the capture below reopens on the new values at once; the
 * account save runs alongside and is awaited only after the reopen.
 */
async function applyRecordedChange(
  recorded: boolean,
  apiBaseUrl: string,
  { reopen = true }: { reopen?: boolean } = {},
): Promise<void> {
  const accountSave = recorded
    ? sendPendingPreferences(apiBaseUrl).catch((error: unknown) => {
        console.warn('Could not save preferences to your account.', error);
      })
    : Promise.resolve();
  await refreshSettingsHint();

  // Reopened rather than patched in place: the offscreen document is handed
  // its settings once, when capture opens, and this keeps a single path that
  // opens one. The activeTab grant survives a stop, so re-minting the stream
  // id needs no new invocation.
  // Signed out by now (a refresh that failed mid-call), the reopen ends
  // at the stop: `startCapture` refuses, and the overlay offers sign-in
  // in place of the capture. No error line goes with it: the capture
  // could not have restarted anyway, and the prompt says why.
  if (reopen && publisher.capturing && activeTabId !== null) {
    await reopenCapture(activeTabId, capturePair);
  } else {
    publisher.republish();
  }
  // Keeps the worker alive until the save settles; it never blocks the reopen.
  await accountSave;
}

/**
 * Reopen the running capture on `pair`, keeping its start: stop, then start the
 * same tab again. The `activeTab` grant survives a stop, so re-minting the
 * stream id needs no new invocation.
 */
async function reopenCapture(tabId: number, pair: SessionLanguagePair | undefined): Promise<void> {
  // Marked before the stop: a pick landing while the capture is down is newer
  // than `pair`, and the reopened start's answer applies it.
  const pickMark = startRoutes.markStart();
  publisher.keepStartAcrossReopen();
  await stopCapture();
  await startCapture(tabId, { reopening: true, languagePair: pair, pickMark });
}

async function refreshSettingsHint(): Promise<void> {
  // Taken first: runs overlap and settle out of order, and the reporter applies
  // only the newest run's outcome.
  const run = relayFailures.beginSettingsRun();
  const account = await loadSettings();
  const { languagePair, voice, outbound } = account;
  // Idle overlays show the account's default, which their own room memory
  // overrides on the page; the captured tab shows the pair its call runs on,
  // with that pair's voices.
  settingsHint = { languagePair, voice, outbound };
  const call = capturePair ? await loadSettings(capturePair) : account;
  publisher.setSettings({
    languagePair: call.languagePair,
    voice: call.voice,
    outbound: call.outbound,
  });
  try {
    await patch.sync(outbound);
    relayFailures.settingsSettled(run, outbound, true);
  } catch (err) {
    // Reported, not swallowed. Silence here means the setting says on, no page
    // ever gets patched, and the only thing the user is ever told is to reload —
    // which cannot help and costs them their capture.
    // The browser's own wording is English whatever the reader's language is, so
    // it goes to the console and the overlay gets the dictionary sentence only.
    console.warn('[chatofy] could not prepare the page for the outbound microphone', err);
    relayFailures.settingsSettled(run, outbound, false);
  }
}

/**
 * The capture that is starting, from the hand-over until offscreen answers its
 * `begin` (`src/capture-start-window.ts`). `publisher.capturing` is false in
 * that window, and a change made in it must still reach the capture: a voice
 * as soon as `begin` is sent, and the pair, the outbound switch and mic
 * processing by a reopen once the start answers.
 *
 * Built when the worker starts, not at module scope: `wxt prepare` loads this
 * file with the worker body stripped, and a module-scope value referring to
 * `reopenCapture` would keep the whole start path, and its imports, alive.
 */
let startRoutes: WorkerCaptureStartRoutes;

function createStartRoutes(): WorkerCaptureStartRoutes {
  return createWorkerCaptureStartRoutes({
    loadSettings: (pair) => loadSettings(pair),
    reopen: reopenCapture,
    remember: rememberRoomPair,
    recordAccountPair: async (pair) => {
      const recorded = await recordSyncedFields({ languagePair: pair });
      const { apiBaseUrl } = await loadSettings();
      await applyRecordedChange(recorded, apiBaseUrl, { reopen: false });
    },
    runningTabId: () => (publisher.capturing ? activeTabId : null),
    clearMismatch: () => publisher.clearMismatch(),
  });
}

/**
 * A voice change from any surface: kept when asked, and handed to a running
 * capture in place. One handler for the worker's life, because its queue is
 * what keeps a late drag position from landing after the value let go on.
 */
const voiceChange = createWorkerVoiceChange({
  // The running call's own pair and voices; the account's when nothing runs.
  loadSettings: () => loadSettings(capturePair),
  record: recordSyncedFields,
  sendPending: sendPendingPreferences,
  afterRecorded: async () => {
    // The overlay's own voice controls read these.
    await refreshSettingsHint();
    publisher.republish();
  },
  isCapturing: () => publisher.capturing || startRoutes.startWindow.beginSent,
  sendToOffscreen: (message) => {
    void chrome.runtime.sendMessage(message).catch(() => undefined);
  },
});

/**
 * Start capturing a tab, unless one of the gates below refuses.
 *
 * `reopening` is the settings handler handing a running capture new settings:
 * the reopened capture keeps the original start, so the indicator's timer does
 * not restart mid-call.
 */
async function startCapture(
  tabId: number,
  {
    reopening = false,
    languagePair,
    pickMark = startRoutes.markStart(),
  }: { reopening?: boolean; languagePair?: unknown; pickMark?: number } = {},
): Promise<void> {
  // `pickMark` is taken before the first await: a pair picked on this tab from
  // here on is newer than any this start reads, and its answer applies it.
  await localeReady;
  // The gate that makes "off on this platform" mean something, and it is HERE
  // rather than only in `toggleCaptureFor` because this is the choke point every
  // route reaches. The popup's Start message calls this directly, and so does the
  // settings handler when it reopens a running capture — a check upstream would
  // have left both able to record on a platform the user had switched off.
  if (!(await runsOnTab(tabId))) return;

  // Nothing is captured before the recording notice has been read, from any
  // route: the popup withholds Start, but the shortcut, the menu, the overlay
  // and a settings reopen all arrive here without it. A read that fails throws
  // to the caller's failure report, so the gate fails closed.
  const noticeAdmits = await noticeAdmitsStart(tabId, {
    noticeSeen: recordingNoticeSeen,
    capturedTabId: activeTabId,
    publishCaptureError: (message, once) => publisher.publishError('capture', message, once),
    render: renderTo,
    idleState: idleOverlayState,
    openNotice: () => openWelcome('notice'),
  });
  if (!noticeAdmits) return;

  // Signed out, nothing is captured at all. Checked here and not left to the
  // offscreen document, which does refuse without a token — but only after this
  // tab's audio has been taken and the offscreen document opened, for a capture
  // that could never start. Answered in the overlay of the tab that asked, opened
  // to its sign-in prompt: the shortcut and the menu have no surface of their
  // own, and a refusal behind a collapsed pill is one nobody sees.
  if ((await loadAccessToken()) === null) {
    setSignedIn(false);
    refuseSignedOutStart(tabId, {
      capturedTabId: activeTabId,
      republish: (once) => publisher.republish(once),
      render: renderTo,
      idleState: idleOverlayState,
    });
    return;
  }

  // The pair this call runs on: the one the popup sent (a pick, or the room's
  // memory it already read), a reopen's own, or the room's remembered one — and
  // the account's default when there is none. Neither the account nor the room
  // is written by a start (`call-language-pair.ts`).
  const tabUrl = (await chrome.tabs.get(tabId).catch(() => undefined))?.url;
  const startPair = await startPairOf(languagePair, () => readRoomPair(tabUrl));

  // Everything that can refuse runs before anything the reader sees changes, and
  // a failure after the hand-over stops the capture rather than leaving the old
  // tab recorded behind a blank overlay (`src/capture-start-sequence.ts`).
  await runCaptureStart(tabId, {
    ensureOffscreen: () => offscreen.ensure(),
    mintStreamId: (target) => chrome.tabCapture.getMediaStreamId({ targetTabId: target }),
    loadSettings: () => loadSettings(startPair),
    handOver: (target) => {
      // The previous meeting's transcript must not appear in this one's overlay.
      // Without this, capturing meeting A, stopping, and capturing meeting B in
      // another tab renders A's lines in B's overlay — and `query` hands them to
      // B's popup too.
      publisher.reset({ reopening });
      relayFailures.resetRelay();
      startRoutes.startWindow.handOver(target, pickMark);
      // Tell the tab we are leaving that it is no longer being captured, before
      // `activeTabId` moves. Otherwise its overlay keeps showing the recording
      // indicator for a capture that has moved elsewhere.
      if (activeTabId !== null && activeTabId !== target) {
        renderTo(activeTabId, OverlayPublisher.blank());
      }
    },
    recordTarget: async (target) => {
      setActiveTab(target);
      // Awaited, not fired off. This is the only record of which tab is being
      // captured that survives the worker, and the worker can be killed between
      // here and `begin` — leaving a capture running that the next worker has no
      // render target for, so its recording indicator would have nowhere to go.
      await chrome.storage.session.set({ [ACTIVE_TAB_KEY]: target });
    },
    refreshPatched,
    begin: async (streamId, target, settings) => {
      // Before the send, so a change forwarded in the same moment is not lost:
      // landing ahead of `begin` it is overwritten, and `resendVoice` repairs it.
      const startId = startRoutes.startWindow.begun(settings);
      // Past every refusal: from here this IS the call's pair, for its reopens,
      // its voice changes and what its panel shows.
      setCapturePair(settings.languagePair);
      void refreshSettingsHint().catch(() => undefined);
      // Nothing is remembered for the room here. A room keeps only a pair
      // someone picked on it (popup, panel, the mismatch hint's Switch), so a
      // room started on the account's default follows that default when
      // Settings changes it later.
      await chrome.runtime.sendMessage({
        to: 'offscreen',
        type: 'begin',
        streamId,
        tabId: target,
        settings,
        patched: patch.has(target),
        locale,
        startId,
      });
    },
    resendVoice: voiceChange.sendCurrent,
    stop: stopCapture,
  });
}

async function stopCapture(): Promise<void> {
  startRoutes.startWindow.close();
  setCapturePair(undefined);
  await offscreen.endCapture();
  // A stop this worker performed is authoritative — there is nothing left to ask
  // and nothing left to wait for. Without this, a status that never arrived would
  // leave the guess in place and suppress the very publish that takes the
  // indicator down, leaving it claiming a recording that has ended.
  publisher.clearCaptureUnknown();
  relayFailures.resetRelay();
  publisher.publishStopped();
}

/**
 * Start capturing this tab, or stop if it is already the one being captured.
 *
 * The single entry point behind every way of invoking the extension: the keyboard
 * shortcut, the context menu, and the overlay's own button. They differ only in
 * how Chrome hands over the tab.
 */
async function toggleCaptureFor(tab: chrome.tabs.Tab | undefined): Promise<void> {
  const tabId = tab?.id;
  if (tabId === undefined) return;

  if (publisher.capturing && activeTabId === tabId) {
    await stopCapture();
    return;
  }

  // Checked here as well as inside `startCapture`, so a switched-off platform
  // does not first produce the "cannot capture this tab" banner below on its way
  // to being refused anyway. The one in `startCapture` is the load-bearing one.
  //
  // Silent, both times. There is no overlay on a page Chatofy is off for, so
  // there is nowhere to render a complaint; the context-menu item is withheld
  // from that platform and the popup says so in words. A shortcut doing nothing
  // IS what the person who switched it off asked for.
  if (!runsOn(enablement, meetingSiteOf(tab?.url))) return;

  await localeReady;
  const support = supportOf(tab?.url);
  if (!support.ok) {
    // Sent straight to the tab rather than through the publisher, which only ever
    // addresses the captured one. On a page outside the match patterns there is no
    // content script listening and nothing happens, which is the right outcome:
    // the shortcut is global, and a page with no overlay has nowhere to complain.
    renderTo(tabId, {
      ...OverlayPublisher.blank(),
      errors: { capture: support.message },
      shortcut: shortcutHint,
    });
    return;
  }

  // Capture already running on another tab: `startCapture` clears that tab's
  // overlay before taking this one, so a plain start is the whole move.
  await startCapture(tabId);
}

/**
 * The path from the user's microphone into the meeting page stopped working.
 *
 * Reported once per state change rather than per frame: this fires at the rate
 * audio is produced, and a banner rewritten five times a second is a flicker.
 * Written to the worker's own `relay` slot, never `outbound`: the offscreen
 * document replaces `outbound` on every status push, which would wipe this.
 */
const relayFailures = new RelayFailureReporter({
  publish: (message) => publisher.publishError('relay', message),
  clear: () => publisher.clearError('relay'),
  showing: () => publisher.current.errors.relay,
  capturing: () => publisher.capturing,
  translate: (key) => t(key),
});

/**
 * Report a failed start or toggle, from the tab that asked when it is known.
 *
 * Never by taking the recording indicator down on a tab that is still recorded:
 * see `startFailureTarget`.
 */
function reportToggleFailure(err: unknown, askingTabId?: number): void {
  // Chrome's and the offscreen document's errors are English for a developer:
  // logged here, and the reader is told in their own language.
  console.warn('[chatofy] capture toggle failed', err);
  void localeReady.then(() => showToggleFailure(err, askingTabId));
}

function showToggleFailure(err: unknown, askingTabId?: number): void {
  const message = readerMessage(err, 'extension.error.tabCaptureFailed');
  const target = startFailureTarget(publisher.capturing, activeTabId, askingTabId);
  switch (target.kind) {
    case 'replace':
      relayFailures.resetRelay();
      publisher.publishCaptureError(message);
      return;
    case 'askingTab':
      renderTo(target.tabId, { ...idleOverlayState(), errors: { capture: message }, expand: true });
      return;
    case 'keepCapture':
      publisher.publishError('capture', message);
  }
}

/**
 * Name the context menu item after what a click on it will actually do.
 *
 * Chrome has no per-tab menu title and no "about to be shown" event outside Firefox,
 * so the title is recomputed against the tab the user is looking at — on every state
 * change, and whenever the focused tab or window changes. The comparison is against
 * the CAPTURED tab, not merely `capturing`: with a meeting running in one tab, the
 * item on a second meeting tab starts that one, and "stop" there would name the
 * wrong action.
 */
async function refreshMenuTitle(): Promise<void> {
  await localeReady;
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  const stops = publisher.capturing && activeTabId !== null && tab?.id === activeTabId;
  await chrome.contextMenus.update(TOGGLE_MENU_ID, {
    title: stops ? t('extension.menu.stop') : t('extension.menu.start'),
    // Withheld from platforms Chatofy is off for. In a call window with no
    // toolbar this menu is the only way in, so leaving it there would offer an
    // action the worker has already decided to refuse — and on Facebook, where
    // there is no icon and no badge to explain, that refusal would be invisible.
    // A missing item explains itself.
    documentUrlPatterns: enabledMeetingPatterns((site) => runsOn(enablement, site)),
  });
}

/**
 * Whether Chatofy may act on a tab, resolved from the tab's current URL.
 *
 * Asked rather than remembered: a tab that was a Meet when capture started can
 * navigate, and the answer that matters is the one at the moment of acting. A
 * tab that cannot be read at all resolves to allowed, matching `runsOn`'s rule
 * for an unidentifiable site — refusing on a failed lookup would break capture
 * for a reason nothing on screen could explain.
 */
async function runsOnTab(tabId: number): Promise<boolean> {
  const tab = await chrome.tabs.get(tabId).catch(() => undefined);
  return runsOn(enablement, meetingSiteOf(tab?.url));
}

/**
 * Bring everything that depends on the preference back into line.
 *
 * A capture already running on a platform that has just been switched off is
 * STOPPED. Leaving it would contradict the person who just said the extension
 * should not act there, and it is also the only ordering that keeps the
 * recording indicator honest: the content script refuses to unmount the overlay
 * while it believes a capture is live, so the stop has to come from here for the
 * indicator to go away legitimately rather than by being hidden.
 */
async function applySiteEnablement(next: SiteEnablement): Promise<void> {
  enablement = next;
  await refreshMenuTitle().catch(() => undefined);
  if (!publisher.capturing || activeTabId === null) return;
  const tab = await chrome.tabs.get(activeTabId).catch(() => undefined);
  if (runsOn(enablement, meetingSiteOf(tab?.url))) return;
  await stopCapture();
}

export default defineBackground(() => {
  startRoutes = createStartRoutes();
  localeReady = loadLocale();
  // Applied live here, unlike a page: the worker holds nothing formatted that a
  // change would strand, and the next string it produces is simply in the new
  // language. The menu title is the one already on screen.
  followLocale((next) => {
    applyLocale(next);
    void refreshMenuTitle().catch(() => undefined);
  });

  // Read on every worker start and followed while it lives: the grant page is
  // answered in a tab, and the overlay's notice has to follow it there.
  watchMicrophonePermission(setMicrophone);

  signedInKnown = loadAccessToken()
    .then((token) => setSignedIn(token !== null))
    // Unread stays unknown, which the overlay shows as signed in.
    .catch(() => undefined);

  // Read early and kept in module scope: the worker is restarted constantly and
  // this is one `getAll` per restart, not per push.
  void chrome.commands
    .getAll()
    .then((commands) => {
      shortcutHint = commands.find((c) => c.name === TOGGLE_COMMAND)?.shortcut || undefined;
      publisher.setShortcut(shortcutHint);
    })
    .catch(() => undefined);

  // Restored first: the registration sync below publishes, and publishing before
  // the patched tabs are back would tell whoever is mid-meeting to reload.
  void (async () => {
    await patch.restore();
    const stored = await chrome.storage.session.get([ACTIVE_TAB_KEY, CAPTURE_PAIR_KEY]);
    if (typeof stored[ACTIVE_TAB_KEY] === 'number') setActiveTab(stored[ACTIVE_TAB_KEY]);
    capturePair = parseCallPair(stored[CAPTURE_PAIR_KEY]);
    await refreshSettingsHint();
  })().catch(() => undefined);

  // Whether a capture is still running is the one piece of state that cannot be
  // restored from storage, because only the offscreen document knows: it holds
  // the audio graph and outlives this worker, which Chrome ends after about
  // thirty seconds of quiet. A restarted worker starts at `capturing: false`, and
  // several paths would republish that — a settings write, a tab update, a
  // failure inside the restore above — taking the recording indicator down in a
  // meeting that is still being recorded.
  //
  // Marked synchronously, before anything is awaited: the answer can come back
  // faster than a promise chain, and marking afterwards would leave the flag set
  // by the very reply meant to clear it. Marking when nothing is capturing costs
  // nothing — the restore above has not set a render target yet.
  //
  // If there is no document there is nothing running, and that IS the answer, so
  // the guess ends there. If there is one and the message fails, the flag stays:
  // not knowing is exactly the case it exists for, and leaving the indicator
  // alone is the safe half of the failure.
  publisher.markCaptureUnknown();
  void offscreen
    .requestStatus()
    .then((asked) => {
      if (!asked) publisher.clearCaptureUnknown();
    })
    .catch(() => undefined);

  // The popup writes the same two values this overlay shows. Without this, changing
  // the language pair there would leave a running overlay showing the old one.
  chrome.storage.onChanged.addListener(() => {
    void refreshSettingsHint()
      .then(() => publisher.republish())
      .catch(() => undefined);
  });

  // Once the notice is read, the line saying it must be is no longer true:
  // taken off the captured tab's overlay and every other meeting tab's.
  watchRecordingNoticeSeen(() => {
    if (publisher.current.errors.capture === unreadNoticeMessage()) {
      publisher.clearError('capture');
    }
    void rebroadcastOverlays({
      meetingTabIds,
      capturedTabId: activeTabId,
      republish: () => publisher.republish(),
      render: renderTo,
      idleState: idleOverlayState,
    });
  });

  // Signing in or out flips every overlay between Start and Sign in, without a
  // reload. Only on a flip: a refresh renewing the session changes nothing shown.
  onSignedInChanged((signedIn) => {
    setSignedIn(signedIn);
    void rebroadcastOverlays({
      meetingTabIds,
      capturedTabId: activeTabId,
      republish: () => publisher.republish(),
      render: renderTo,
      idleState: idleOverlayState,
    });
  });

  // Created here rather than on every worker start: Chrome persists menu items, and
  // creating one that already exists fails with a duplicate id.
  chrome.runtime.onInstalled.addListener((details) => {
    // First-run setup, on a fresh install only. An update or a Chrome update also
    // fires this, and someone who already has the extension set up must not be
    // handed the welcome page again; a reader who upgraded from a build without it
    // finishes any open step from the popup instead.
    // A reinstall by hand that kept this profile's storage is an `install` too,
    // and a reader whose required steps are all done must not be sent through
    // setup again.
    if (details.reason === 'install') {
      void loadSetupProgress()
        .then((progress) => (missingRequiredStep(progress) === null ? undefined : openWelcome()))
        .catch((error: unknown) =>
          console.warn('[chatofy] could not open the welcome page', error),
        );
    }
    // After the stored language is applied: the title is set once here, and the
    // `refreshMenuTitle` that would rename it may already have run and found no item.
    void localeReady.then(() =>
      chrome.contextMenus.removeAll(() => {
        chrome.contextMenus.create({
          id: TOGGLE_MENU_ID,
          // Nothing is being captured at install time; `refreshMenuTitle` owns it
          // from here on.
          title: t('extension.menu.start'),
          // Not `['page']`. A call window is almost entirely video, and a right-click
          // on a video element is not a page context — the item would be missing
          // exactly where it is the only way in.
          contexts: ['all'],
          documentUrlPatterns: [...MEETING_URL_PATTERNS],
        });
      }),
    );
  });

  // Read on every worker start, and watched for the rest of its life. The read
  // also rebuilds the menu, which is why it is not merged into the block above:
  // the item's patterns depend on it, and a restarted worker would otherwise
  // offer "start translating" on a platform it has been told to leave alone.
  void loadSiteEnablement()
    .then((stored) => applySiteEnablement(stored))
    .catch(() => undefined);
  watchSiteEnablement((next) => {
    void applySiteEnablement(next).catch(() => undefined);
  });

  // Switching tab or window changes which tab the menu item would act on, and the
  // worker is restarted often enough that the title has to be rebuilt on start too.
  void refreshMenuTitle().catch(() => undefined);
  chrome.tabs.onActivated.addListener(() => {
    void refreshMenuTitle().catch(() => undefined);
  });
  chrome.windows.onFocusChanged.addListener(() => {
    void refreshMenuTitle().catch(() => undefined);
  });

  chrome.commands.onCommand.addListener((command, tab) => {
    if (command !== TOGGLE_COMMAND) return;
    // The tab acted on, which is the one a failure is reported to.
    let askedTabId = tab?.id;
    void (async () => {
      // Chrome usually supplies the tab. When it does not, the focused window's
      // active tab is the one the person just pressed the key in.
      const target = tab ?? (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0];
      askedTabId = target?.id;
      await toggleCaptureFor(target);
    })().catch((err: unknown) => reportToggleFailure(err, askedTabId));
  });

  chrome.contextMenus.onClicked.addListener((info, tab) => {
    if (info.menuItemId !== TOGGLE_MENU_ID) return;
    toggleCaptureFor(tab).catch((err: unknown) => reportToggleFailure(err, tab?.id));
  });

  // The web app's half of signing in (`src/web-sign-in.ts`). The manifest's
  // `externally_connectable` lets only the web origin reach this at all; the
  // origin is checked again here so widening that list cannot widen who signs
  // this browser in. Anything else gets no answer, which the sender reads as
  // nobody listening.
  const webOrigin = new URL(WEB_BASE_URL).origin;
  chrome.runtime.onMessageExternal.addListener((message, sender, sendResponse) => {
    const code = webSignInCodeOf(message, sender, webOrigin);
    if (code === null) return undefined;
    void loadSettings()
      .then(async (settings) => {
        const answer = await completeWebSignIn(settings.apiBaseUrl, code);
        sendResponse(answer);
        // Then the new account's language, read now rather than at the next popup
        // open, so the pages and overlays that follow the key switch to it at once.
        // After the answer, so the web page is not kept waiting on a second
        // request, and its failure is not the sign-in's: the session is stored.
        if (answer.ok) await fetchAccountLocale(settings.apiBaseUrl).catch(() => null);
      })
      .catch(() => sendResponse({ ok: false, reason: 'failed' } as const));
    // Keeps the channel open for the answer above.
    return true;
  });

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    const forWorker = forContext(message, 'worker');
    if (!forWorker) return undefined;

    switch (forWorker.type) {
      case 'start':
        // Errors are reported through the same channel as everything else rather
        // than rejected at the caller: the popup may already be closed by the time
        // capture fails, and a rejected promise nobody is holding is a silent
        // failure.
        startCapture(forWorker.tabId, { languagePair: forWorker.languagePair }).catch(
          (err: unknown) => reportToggleFailure(err, forWorker.tabId),
        );
        return undefined;

      case 'stop':
        void stopCapture();
        return undefined;

      case 'settings':
        void (async () => {
          const current = await loadSettings();
          // Parsed, not trusted: the sender may be a content script, whose
          // message `sendMessage` types as `any`. A pair that fails the registry
          // keeps the stored one rather than writing a start the server refuses,
          // and a detect pair this build cannot offer is turned into one it can.
          const micProcessing = micProcessingSchema.safeParse(forWorker.micProcessing);
          const next = {
            ...current,
            outbound: forWorker.outbound === true,
            // Kept when absent or unreadable: the overlay sends this message too,
            // and it has no control for the mic processing switches.
            micProcessing: micProcessing.success ? micProcessing.data : current.micProcessing,
          };
          await saveSettings(next);
          // The pair is the account's default, so it goes to its store (and its
          // cache, which `refreshSettingsHint` and the next capture read) rather
          // than to this machine's settings. Absent from the popup and the
          // overlay: theirs is the call's pair (`callPair`).
          const recorded = await recordSyncedFields({
            languagePair: parseCallPair(forWorker.languagePair),
          });
          // A running call keeps its own pair, so only this machine's fields
          // are worth reopening it for.
          const reopen =
            next.outbound !== current.outbound ||
            JSON.stringify(next.micProcessing) !== JSON.stringify(current.micProcessing);
          await applyRecordedChange(recorded, current.apiBaseUrl, { reopen });
        })().catch(reportToggleFailure);
        return undefined;

      case 'callPair': {
        // Only from the overlay on a meeting page: the room is the sender's own
        // top frame, which the page cannot forge.
        if (!isOverlaySender(sender, chrome.runtime.id)) return undefined;
        const tab = { id: sender.tab?.id, url: sender.url };
        void startRoutes
          .callPair(tab, forWorker.languagePair)
          .catch((err: unknown) => reportToggleFailure(err, sender.tab?.id));
        return undefined;
      }

      case 'roomPair': {
        // Only from the popup: the one page that picks a pair for a room
        // without being on it, and it names the room by its tab's URL.
        if (
          !isExtensionPageSender(sender, chrome.runtime.id, chrome.runtime.getURL('popup.html'))
        ) {
          return undefined;
        }
        const pair = parseCallPair(forWorker.languagePair);
        const url = typeof forWorker.url === 'string' ? forWorker.url : undefined;
        if (!pair || url === undefined) {
          sendResponse({ remembered: false });
          return undefined;
        }
        rememberRoomPair(url, pair).then(
          (remembered) => sendResponse({ remembered }),
          (error: unknown) => {
            console.warn('[chatofy] could not remember the languages for this call', error);
            sendResponse(null);
          },
        );
        // `true` keeps the message channel open for the response above.
        return true;
      }

      case 'languageMismatch': {
        // Only from the offscreen document: the popup and the other extension
        // pages share its id and its lack of a tab, so the URL is what says it.
        if (
          !isExtensionPageSender(sender, chrome.runtime.id, chrome.runtime.getURL(OFFSCREEN_PATH))
        ) {
          return undefined;
        }
        const hint = forWorker.hint as { detected?: unknown; languagePair?: unknown } | undefined;
        const detected = languageCodeSchema.safeParse(hint?.detected);
        const pair = languagePairSchema.safeParse(hint?.languagePair);
        if (!detected.success || !pair.success) return undefined;
        publisher.offerMismatch({ detected: detected.data, languagePair: pair.data }, capturePair);
        return undefined;
      }

      case 'languageMismatch.dismiss':
        if (!isOverlaySender(sender, chrome.runtime.id) || sender.tab?.id !== activeTabId) {
          return undefined;
        }
        publisher.dismissMismatch();
        return undefined;

      case 'allowMicrophone':
        if (!isOverlaySender(sender, chrome.runtime.id)) return undefined;
        void openMicrophonePermissionPage().catch((err: unknown) => {
          console.warn('[chatofy] could not open the microphone page', err);
        });
        return undefined;

      case 'voice':
        // Applied in place, never by a reopen: the turns in flight are kept, and
        // a volume drag is heard as it moves (`worker-voice-change.ts`).
        // A failure here is the change not being recorded; the capture itself
        // is fine, so the meeting tab is not told its capture failed.
        voiceChange.handle(forWorker).catch((err: unknown) => {
          console.warn('[chatofy] voice change failed', err);
        });
        return undefined;

      case 'voices': {
        // Only this extension's own pages and content scripts: the answer is
        // fetched with the reader's token.
        if (sender.id !== chrome.runtime.id) return undefined;
        const language = languageCodeSchema.safeParse(forWorker.language);
        if (!language.success) {
          sendResponse(null);
          return undefined;
        }
        void loadSettings()
          .then((settings) => listVoiceCatalog(settings.apiBaseUrl, language.data))
          .then(
            (catalog) =>
              sendResponse(
                catalog.status === 'ready'
                  ? catalog.speedAdjustable === undefined
                    ? { voices: catalog.voices }
                    : { voices: catalog.voices, speedAdjustable: catalog.speedAdjustable }
                  : null,
              ),
            () => sendResponse(null),
          );
        // `true` keeps the message channel open for the response above.
        return true;
      }

      case 'openSettings':
        // A section the page does not have opens the page at its first one,
        // rather than at a hash that selects nothing.
        void openExtensionPage(
          OPTIONS_PAGE,
          isSettingsSection(forWorker.section) ? forWorker.section : undefined,
        ).catch((err: unknown) => {
          console.warn('[chatofy] could not open the settings page', err);
        });
        return undefined;

      case 'signIn':
        // The same handshake the popup starts. Only from the overlay: anything
        // else asking is not a person pressing that button on a meeting page.
        if (!isOverlaySender(sender, chrome.runtime.id)) return undefined;
        void openWebSignIn(WEB_BASE_URL).catch((err: unknown) => {
          console.warn('[chatofy] could not open the web sign-in', err);
        });
        return undefined;

      case 'toggle':
        // From the overlay's own button. The tab comes from the sender rather than
        // the message: a content script has no way to learn its own tab id, and one
        // it claimed could not be trusted anyway.
        toggleCaptureFor(sender.tab).catch((err: unknown) =>
          reportToggleFailure(err, sender.tab?.id),
        );
        return undefined;

      case 'query':
        // Held until this worker knows whether a capture is running, because a
        // query is answered from state directly and so is the one render the
        // suppression in `publish` cannot reach. A page loading during the window
        // after a worker restart would otherwise be told nothing is being
        // recorded, and hide the indicator on a meeting that is.
        //
        // Bounded, because an answer that never comes is a content script that
        // renders nothing at all. On timeout it falls through to what is held,
        // which is the old behaviour rather than a new failure.
        void Promise.race([
          Promise.all([
            publisher.whenCaptureKnown(),
            signedInKnown,
            localeReady,
            // Re-read per ask as well as followed: a grant given while this
            // worker slept fires no change event it could have heard.
            microphonePermission().then(setMicrophone),
          ]),
          new Promise((resolve) => setTimeout(resolve, QUERY_ANSWER_TIMEOUT_MS)),
        ]).then(() => {
          // Only the captured tab gets the captured tab's state. The publisher
          // holds one state for the whole extension, so answering every asker
          // with it told a second meeting — one nobody is recording — that it
          // was being recorded. The popup has no `sender.tab` and is asking
          // about whatever is running, so it keeps the full answer.
          sendResponse(
            sender.tab?.id !== undefined && sender.tab.id !== activeTabId
              ? idleOverlayState()
              : // Decorated at read time (see `current`), so a reload of the
                // last captured tab after a worker restart is still told
                // whether it is signed in.
                publisher.current,
          );
        });
        // `true` keeps the message channel open for the response above.
        return true;

      case 'capture.token':
      case 'capture.hints': {
        // The offscreen document cannot read storage, so it asks here. Refused
        // (no answer) for any sender with a tab: the token is never a page's.
        const answer = answerOffscreenRequest(forWorker, sender);
        if (answer === null) return undefined;
        void answer.then(sendResponse);
        // `true` keeps the message channel open for the response above.
        return true;
      }

      case 'status':
        publisher.applyStatus(forWorker.status);
        // A capture that ended takes its relay failure with it (the publisher
        // already dropped the line); one that is running re-derives the slot,
        // which is how a prepare failure still true reappears in a new capture.
        // Publishes only when the slot's text changes.
        if (!forWorker.status.capturing) relayFailures.resetRelay();
        relayFailures.refresh();
        return undefined;

      case 'capture.started':
        // Only from the offscreen document, which answers each `begin` once. A
        // start that is running takes any pair or capture setting changed while
        // it was starting.
        if (
          !isExtensionPageSender(sender, chrome.runtime.id, chrome.runtime.getURL(OFFSCREEN_PATH))
        ) {
          return undefined;
        }
        startRoutes
          .started(forWorker)
          .catch((err: unknown) => reportToggleFailure(err, activeTabId ?? undefined));
        return undefined;

      case 'transcript':
        publisher.applyTranscript(forWorker.lines);
        return undefined;

      case 'outbound.command': {
        // Straight through. This worker does not interpret the audio, and it is
        // the only context that can reach a tab from the offscreen document.
        const target = activeTabId;
        if (target === null) {
          relayFailures.relayFailed(
            'extension.error.relayTabLost',
            'the meeting tab is no longer being tracked',
          );
          return undefined;
        }
        // Numbered before sending: sends settle out of order, and only a
        // success newer than the latest failure may clear it.
        const seq = relayFailures.nextSend();
        void chrome.tabs
          .sendMessage(target, {
            to: 'content',
            type: 'outbound.command',
            command: forWorker.command,
          })
          .then(
            // Delivered, so the relay failure is over. Publishes nothing when
            // none is showing, which is every frame of a healthy relay.
            () => relayFailures.relayDelivered(seq),
            // Reported rather than dropped. Silence here is the user talking into
            // a meeting that stopped receiving them, with nothing on screen saying
            // so.
            () =>
              relayFailures.relayFailed(
                'extension.error.relayTabUnreachable',
                'the meeting tab stopped accepting audio',
                seq,
              ),
          );
        return undefined;
      }

      case 'outbound.transmitting':
        // Only from the tab being captured. The patch runs on every matching
        // meeting page, so a second one's mute toggle would otherwise drive this
        // capture's gate.
        if (sender.tab?.id !== activeTabId) return undefined;
        void chrome.runtime
          .sendMessage({
            to: 'offscreen',
            type: 'outbound.transmitting',
            transmitting: forWorker.transmitting,
          })
          .catch(() => undefined);
        return undefined;

      default:
        return undefined;
    }
  });

  // A tab that closes or navigates takes the capture with it. Without this the
  // offscreen document would keep a dead stream open and the overlay would claim to
  // be capturing a tab that no longer exists.
  chrome.tabs.onRemoved.addListener((tabId) => {
    void patch.forget(tabId);
    if (tabId === activeTabId) void stopCapture();
  });

  // A tab that navigates or reloads throws its document away, and with it the
  // page-world patch. `onRemoved` does not fire for that — it only fires on
  // close — so without this a reloaded meeting would stay marked as patched and
  // the overlay would keep claiming the user's speech was reaching it.
  //
  // Unfiltered, because `chrome.tabs.onUpdated` takes no filter; that is a
  // `webNavigation` feature, and buying it would mean asking for a permission to
  // avoid a cheap early return.
  chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
    if (changeInfo.status === 'loading' && patch.has(tabId)) {
      void patch.forget(tabId).then((changed) => {
        if (changed && tabId === activeTabId) publisher.republish();
      });
      return;
    }
    // Loaded: ask whether the new document got the patch. This is also what
    // recovers the answer after a service-worker restart, since the page has no
    // way to volunteer it.
    //
    // Only while the feature is on, and only for the tab being captured — this
    // event fires for every page load in the browser, and probing each one would
    // mean an `executeScript` attempt against tabs that have nothing to do with
    // any meeting.
    if (changeInfo.status === 'complete' && settingsHint?.outbound && tabId === activeTabId) {
      void refreshPatched(tabId);
    }
  });
});
