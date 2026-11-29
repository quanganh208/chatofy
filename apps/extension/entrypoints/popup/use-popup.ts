import { useCallback, useEffect, useRef, useState } from 'react';
import type { PreferencesSync } from '@chatofy/api-client';
import type { SessionLanguagePair, UserPreferences } from '@chatofy/types';
import type { CaptureSettings, OverlayState } from '../../src/messages';
import {
  microphonePermission,
  openMicrophonePermissionPage,
} from '../../src/microphone-permission';
import { loadSiteEnablement, type SiteEnablement } from '../../src/site-enablement';
import { applyTheme, dropLegacyTheme, loadTheme } from '../../src/theme';
import { verifyAccessToken } from '../../src/access-token';
import { onSessionStarted } from '../../src/token-storage';
import { PREFERENCES_KEY } from '../../src/preferences-cache';
import { captureVoicesOf, patchFromSynced, syncedFieldsOf } from '../../src/preferences-mapping';
import { createExtensionPreferences } from '../../src/preferences-store';
import { dropLegacySyncedSettings, loadSettings, saveSettings } from '../../src/settings';
import {
  loadSetupProgress,
  onSetupProgressChanged,
  type SetupProgress,
} from '../../src/setup-progress';
import { meetingSiteOf, supportOf } from '../../src/supported-meeting-url';
import { readRoomPair, rememberRoomPair } from '../../src/room-language-memory';
import { popupView, type PopupViewInput } from './popup-view';
import { readCapturedTabId } from './show-translation-panel';
import { t } from '../../src/i18n';
import { useLatestState } from '../../src/use-latest-state';

/**
 * Everything the popup knows, gathered once when it opens.
 *
 * An MV3 popup dies whenever it loses focus, so none of this is cached and none
 * of it is a store: the page is opened, it asks, it renders, it goes away. The
 * popup now does one thing — start or stop on this tab — so it reads only what
 * that needs. Every other setting is edited on the Settings page; the stores in
 * `src/` are unchanged, only the controls moved.
 */

const IDLE_OVERLAY: OverlayState = { capturing: false, lines: [], outbound: 'off', errors: {} };

export function usePopup() {
  const [settings, setSettings] = useLatestState<CaptureSettings>();
  const [progress, setProgress] = useState<SetupProgress>();
  /**
   * The API refused the stored token. Kept apart from `progress`, which is
   * re-read from storage on every change and would otherwise flip back to
   * signed in while the rejected token is still stored.
   */
  const [tokenRejected, setTokenRejected] = useState(false);
  const [tab, setTab] = useState<PopupViewInput['tab']>();
  const [url, setUrl] = useState('');
  const [enablement, setEnablement] = useState<SiteEnablement>({
    enabled: true,
    disabledSites: [],
  });
  const [overlay, setOverlay] = useState<OverlayState>();
  const [captureKnown, setCaptureKnown] = useState(false);
  /** The capture runs in a tab other than the one under the popup. */
  const [captureElsewhere, setCaptureElsewhere] = useState(false);
  const [micGranted, setMicGranted] = useState(true);
  /** Set only by a Start that found no tab; cleared by the next action. */
  const [transient, setTransient] = useState<string>();
  /**
   * What the room memory did on this call, for the one hint line: the pair was
   * picked up from it, or a change here was just written to it.
   */
  const [roomHint, setRoomHint] = useState<'restored' | 'remembered'>();
  /**
   * The pair this call runs on when it is not the account's: the room's
   * remembered pair, or one picked here for this room. Undefined follows the
   * account. Held apart from `settings`, which the account store refreshes and
   * which is the default for rooms with no memory.
   */
  const [callPair, setCallPair] = useState<SessionLanguagePair>();
  const restoreTriedRef = useRef(false);
  /** The account store for this popup's lifetime, present only while signed in. */
  const storeRef = useRef<PreferencesSync>(null);
  const heldRef = useRef(false);

  useEffect(() => {
    void (async () => {
      // First, and awaited: the ground should not change once the reader looks.
      applyTheme(await loadTheme());

      const stored = await loadSettings();
      setSettings(() => stored);
      // Painted from storage, corrected by the API on a definite refusal only:
      // awaiting the round trip would hold the popup blank on a slow network.
      void verifyAccessToken(stored.apiBaseUrl).then((valid) => {
        if (!valid) setTokenRejected(true);
      });
      setMicGranted((await microphonePermission()) === 'granted');

      const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
      setEnablement(await loadSiteEnablement());
      setUrl(active?.url ?? '');
      setTab({ support: supportOf(active?.url), site: meetingSiteOf(active?.url) });

      // `catch`: with no worker listening this is `undefined`, "not capturing".
      const state = (await chrome.runtime
        .sendMessage({ to: 'worker', type: 'query' })
        .catch(() => undefined)) as OverlayState | undefined;
      // Read before the state is published, so a capture in another tab never
      // paints as "this call" for a frame. A failed read keeps "this tab".
      const capturedTabId = state?.capturing
        ? await readCapturedTabId().catch(() => undefined)
        : undefined;
      setCaptureElsewhere(
        capturedTabId !== undefined && active?.id !== undefined && capturedTabId !== active.id,
      );
      setOverlay(state);
      setCaptureKnown(true);
    })();
  }, [setSettings]);

  // The setup marks, read now and again whenever the welcome page or the worker
  // changes one of them — a sign-in finishing while this popup is open moves it
  // out of the setup state by itself. A failed read stays `undefined`: nothing
  // shown is the safe answer, since Start must not appear on a guess.
  useEffect(() => {
    let current = true;
    const read = () =>
      void loadSetupProgress()
        .then((next) => {
          if (current) setProgress(next);
        })
        .catch((error: unknown) => console.warn('[chatofy] could not read setup progress', error));
    read();
    const stop = onSetupProgressChanged(read);
    return () => {
      current = false;
      stop();
    };
  }, []);
  useEffect(() => onSessionStarted(() => setTokenRejected(false)), []);

  const signedIn = progress?.signedIn === true && !tokenRejected;
  const effectiveProgress = progress && { ...progress, signedIn };
  const capturing = overlay?.capturing ?? false;
  const capturingRef = useRef(capturing);
  capturingRef.current = capturing;
  const apiBaseUrl = settings?.apiBaseUrl;

  /** A running capture holds the account's pair back until it ends. */
  const syncHold = useCallback((running: boolean) => {
    const store = storeRef.current;
    if (!store || heldRef.current === running) return;
    heldRef.current = running;
    if (running) store.hold();
    else store.release();
  }, []);

  /**
   * The account's preferences, while signed in: the language pair is the one
   * account setting this popup still edits, and the theme it is drawn in. The
   * cache key is watched so a pair the worker wrote is not overwritten later.
   */
  useEffect(() => {
    if (!signedIn || !captureKnown || !apiBaseUrl) return;
    const store = createExtensionPreferences(apiBaseUrl);
    storeRef.current = store;
    heldRef.current = false;
    syncHold(capturingRef.current);

    const unsubscribe = store.subscribe(() => {
      const { preferences } = store.getState();
      setSettings((current) =>
        current ? { ...current, ...syncedFieldsOf(preferences) } : current,
      );
      applyTheme(preferences.theme);
    });
    const onCacheChanged = (
      changes: Record<string, chrome.storage.StorageChange>,
      area: string,
    ) => {
      const next = changes[PREFERENCES_KEY]?.newValue;
      if (area !== 'local' || next === undefined || next === null) return;
      if (JSON.stringify(next) === JSON.stringify(store.getState().preferences)) return;
      // `receive` re-parses it field by field; the cast only names the shape.
      store.receive(next as UserPreferences);
    };
    chrome.storage.onChanged.addListener(onCacheChanged);
    void dropLegacyTheme();
    void dropLegacySyncedSettings();
    void store.start();

    return () => {
      chrome.storage.onChanged.removeListener(onCacheChanged);
      unsubscribe();
      void store.flush().finally(() => store.dispose());
      storeRef.current = null;
    };
  }, [signedIn, captureKnown, apiBaseUrl, syncHold, setSettings]);

  useEffect(() => syncHold(capturing), [capturing, syncHold]);

  /**
   * The worker's copy of the settings it owns: it reopens a running capture on
   * them, and records `outbound` to this machine — and the pair to the account,
   * only when one is passed.
   */
  const sendToWorker = useCallback((next: CaptureSettings, accountPair?: SessionLanguagePair) => {
    void chrome.runtime
      .sendMessage({
        to: 'worker',
        type: 'settings',
        ...(accountPair ? { languagePair: accountPair } : {}),
        outbound: next.outbound,
        micProcessing: next.micProcessing,
      })
      .catch(() => undefined);
  }, []);

  /**
   * A new ACCOUNT pair, for a page that names no room and so has nowhere else
   * to keep a pick: written through the store and sent to the worker. The voices
   * follow the new pair's languages' stored voices.
   */
  const applyAccountPair = useCallback(
    (languagePair: SessionLanguagePair) => {
      const store = storeRef.current;
      if (store) {
        const patch = patchFromSynced(store.getState().preferences, { languagePair });
        if (patch) {
          store.update(patch);
          void store.flush();
        }
      }
      const next = setSettings((current) => {
        if (!current) return current;
        const merged = { ...current, languagePair };
        if (store)
          Object.assign(merged, captureVoicesOf(store.getState().preferences, languagePair));
        return merged;
      });
      if (next) sendToWorker(next, languagePair);
    },
    [setSettings, sendToWorker],
  );

  /**
   * The reader's pick, for this call: remembered for the room this tab is in,
   * and what Start sends. The account's pair stays the default for other rooms;
   * Settings and Welcome are where that is edited. A page that names no room
   * has only the account to keep a pick in, so there it goes to the account.
   */
  const changePair = useCallback(
    (languagePair: SessionLanguagePair) => {
      setCallPair(languagePair);
      void rememberRoomPair(url, languagePair)
        .then((remembered) => {
          setRoomHint(remembered ? 'remembered' : undefined);
          if (!remembered) {
            setCallPair(undefined);
            applyAccountPair(languagePair);
          }
        })
        .catch((error: unknown) =>
          console.warn('[chatofy] could not remember the languages for this call', error),
        );
    },
    [applyAccountPair, url],
  );

  /** Whether the user's own speech is translated into the call. This machine's, not the account's. */
  const setOutbound = useCallback(
    (outbound: boolean) => {
      const next = setSettings((current) => (current ? { ...current, outbound } : current));
      if (next) sendToWorker(next);
    },
    [setSettings, sendToWorker],
  );

  const toggleCapture = useCallback(() => {
    void (async () => {
      // Saved first: the worker reads settings from storage when it opens the
      // offscreen document. `apiBaseUrl` is the build's and `saveSettings` refuses it.
      if (settings) {
        const { apiBaseUrl: _ignored, ...writable } = settings;
        await saveSettings(writable);
      }
      setTransient(undefined);
      if (capturing) {
        await chrome.runtime.sendMessage({ to: 'worker', type: 'stop' }).catch(() => undefined);
        setOverlay(IDLE_OVERLAY);
        return;
      }
      const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (active?.id === undefined) {
        setTransient(t('extension.status.noTab'));
        return;
      }
      // The pair shown here is the pair the call runs on, carried with the
      // Start rather than written to the account first. The worker keeps the
      // room's memory fresh with it once the capture is under way.
      const languagePair = callPair ?? settings?.languagePair;
      await chrome.runtime
        .sendMessage({
          to: 'worker',
          type: 'start',
          tabId: active.id,
          ...(languagePair ? { languagePair } : {}),
        })
        .catch(() => undefined);
      setCaptureElsewhere(false);
      // Optimistic: the popup usually closes before capture opens, and the
      // overlay carries the real answer, including any failure.
      setOverlay({
        capturing: true,
        lines: [],
        outbound: settings?.outbound ? 'monitor' : 'off',
        errors: {},
      });
    })();
  }, [capturing, settings, callPair]);

  const view = popupView({
    progress: effectiveProgress,
    captureKnown,
    overlay,
    tab,
    enablement,
    captureElsewhere,
  });

  /**
   * A room this machine remembers opens on its pair, once, when the popup is
   * ready to start there — never over a running capture, which keeps the pair
   * it runs on. Shown, and carried by Start, for this call only: the account's
   * pair is not touched, so a room with no memory still opens on the default.
   */
  const settingsLoaded = settings !== undefined;
  useEffect(() => {
    if (restoreTriedRef.current || view.kind !== 'ready' || !settingsLoaded) return;
    restoreTriedRef.current = true;
    void readRoomPair(url).then((remembered) => {
      if (!remembered) return;
      setRoomHint('restored');
      // A pick made while the read was out wins over the memory it replaces.
      setCallPair((picked) => picked ?? remembered);
    });
  }, [view.kind, settingsLoaded, url]);

  return {
    view,
    signedIn,
    settings,
    /** The pair this call runs on: the room's, a pick here, or the account's. */
    pair: callPair ?? settings?.languagePair,
    url,
    overlay,
    transient,
    roomHint,
    // Only while the outbound leg is on: Chrome grants the
    // microphone to the extension, and nobody else needs to be asked for it.
    microphoneNeeded: Boolean(settings?.outbound) && !micGranted,
    actions: {
      changePair,
      setOutbound,
      toggleCapture,
      // Opens a tab, which closes this popup; the grant page reports the outcome.
      allowMicrophone: () => void openMicrophonePermissionPage(),
    },
  };
}

export type PopupModel = ReturnType<typeof usePopup>;
