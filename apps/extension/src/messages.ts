import type { Locale } from '@chatofy/i18n';
import type {
  LanguageCode,
  LanguagePair,
  MicProcessing,
  SessionLanguagePair,
  VoiceGender,
} from '@chatofy/types';
import type { OutboundCommand } from './outbound-channel';

/**
 * Everything the four extension contexts say to each other.
 *
 * MV3 splits this feature across a popup, a service worker, an offscreen document
 * and a content script, and `chrome.runtime.sendMessage` carries `any`. A typed
 * union in one file is what stops a renamed field from becoming a message that is
 * silently ignored — there is no compiler error for sending a shape nobody handles,
 * and no runtime error either.
 *
 * Every message names its destination, because all of them arrive at every
 * listener. Without that, the offscreen document sees the popup's messages to the
 * worker and has to guess which are meant for it.
 */

/**
 * How one language's translation is spoken, resolved: every field present.
 *
 * The account stores each field as optional (`voices[language]`), and absent
 * means that language's default; this is the same setup with the defaults
 * filled in, so a leg never has to know what "absent" means.
 */
export interface CaptureVoice {
  /** Whether the translation is spoken at all. Off sends `voiceOutput: false`. */
  speak: boolean;
  gender: VoiceGender;
  /** A token from the voice catalog, opaque. Absent = the gender's default voice. */
  voice?: string;
  /** Speaking rate, 0.5–2. */
  speed: number;
  /**
   * Playback gain, 0..1. Applied here and never sent: the server synthesizes the
   * same audio at any volume, so this is a gain stage in the context that plays
   * it, and moving it must not cost a reconnect.
   */
  volume: number;
}

/**
 * A change to one language's voice. `voice: null` clears the token back to the
 * gender's default, the same meaning it has in a preferences PATCH; absent
 * leaves the token alone.
 */
export type CaptureVoicePatch = Partial<Omit<CaptureVoice, 'voice'>> & { voice?: string | null };

export interface CaptureSettings {
  /**
   * Which way the MEETING is translated: what the other participants say, into
   * the language the user reads. The user's own speech is translated the other
   * way, derived from this rather than configured beside it — two pairs a user
   * could set independently is two ways to describe one conversation.
   *
   * The source may be `detect`: the meeting's turns are then identified one by
   * one, and the user's own leg runs from the target into the other identifiable
   * language (`outboundPairOf`).
   */
  languagePair: SessionLanguagePair;
  /** How the meeting's translation is spoken: the pair target's stored voice. */
  voice: CaptureVoice;
  /**
   * How the user's own translation is spoken: the stored voice of the language
   * the other people hear. No `speak`, because that leg exists to be heard — a
   * silent outbound translation reaches nobody. No `volume` either: the stored
   * volume is the reader's own listening level for that language, shared with
   * web, and the people in the meeting set how loud they hear anyone with their
   * own controls. The leg plays at full level wherever it plays.
   */
  outboundVoice: Omit<CaptureVoice, 'speak' | 'volume'>;
  /** `http(s)://host` of the API. The socket URL is derived from it. */
  apiBaseUrl: string;
  /** Report per-turn timings to the server. Off unless someone is collecting. */
  reportMetrics: boolean;
  /**
   * Translate what the USER says as well, and send it to the meeting.
   *
   * Off by default, and that is not timidity: this leg reaches into the
   * meeting page and replaces what everyone else hears from this microphone. It
   * has to be a choice someone made.
   */
  outbound: boolean;
  /**
   * Browser mic processing for both microphones this capture opens. Echo
   * cancellation off is safe here because `applyMicrophoneGate` silences the mic
   * at the source while our audio plays.
   */
  micProcessing: MicProcessing;
  /**
   * Which saved AI Context this meeting runs under, by its id, or absent for
   * none.
   *
   * The id only, never the content: the popup and the web app share a bearer
   * token and nothing else, so the context itself — topic, hotwords, glossary —
   * is fetched from the API at the start of a capture rather than carried here.
   * One id for the whole meeting, not one per leg: both legs
   * translate the same conversation, and the glossary they read is keyed by
   * language rather than by role for exactly that reason.
   */
  contextId?: string;
}

/**
 * What the outbound leg is doing, in the words the overlay shows.
 *
 * `monitor` is not a degraded `sending` — it is the honest name for translating
 * the user's speech and playing it back to the user alone, which is all that is
 * possible until the meeting page carries the injection patch.
 */
export type OutboundState = 'off' | 'monitor' | 'sending' | 'muted';

export type ExtensionMessage =
  /**
   * Popup → worker: begin translating this tab.
   *
   * `languagePair` is the pair the popup shows for this call — the room's own
   * when it remembers one — and the capture runs on it without the account's
   * pair being touched. Absent, the worker looks the room up itself, and falls
   * back to the account's pair for a room it does not know.
   */
  | { to: 'worker'; type: 'start'; tabId: number; languagePair?: SessionLanguagePair }
  /** Popup → worker: stop. */
  | { to: 'worker'; type: 'stop' }
  /**
   * Overlay → worker: start or stop, whichever the sending tab is not doing.
   *
   * No tab id: a content script cannot learn its own, and the worker reads it from
   * the message sender, which the page cannot forge.
   */
  | { to: 'worker'; type: 'toggle' }
  /**
   * Overlay → worker: start the web sign-in, the same one the popup starts.
   *
   * The worker opens the tab rather than the content script: the handshake's
   * verifier lives in `storage.session`, which a content script cannot read, and
   * a meeting page has no business holding it. Honoured only from this
   * extension's own content script on a meeting page (`isOverlaySender`).
   */
  | { to: 'worker'; type: 'signIn' }
  /**
   * Overlay → worker: store these and apply them now.
   *
   * The worker owns the write rather than the content script doing it directly, for
   * two reasons. The offscreen document is handed its settings once, when capture
   * opens, so a language pair changed mid-call has to reopen the capture — which only
   * the worker can do. And importing the settings module into a content script
   * pulled the whole shared types package onto every meeting page.
   */
  | {
      to: 'worker';
      type: 'settings';
      /**
       * The account's default pair, from the surfaces that edit it (Settings,
       * Welcome). Absent from the popup and the overlay, whose pair is the
       * call's (`callPair`), not the account's.
       */
      languagePair?: SessionLanguagePair;
      outbound: boolean;
      /**
       * Absent from the overlay, which offers no control for it: the worker keeps
       * the stored value then, so a change made in the page cannot reset it.
       */
      micProcessing?: MicProcessing;
    }
  /**
   * Overlay → worker: this call runs on this pair.
   *
   * Remembered for the room the sending tab is in, and applied to its capture
   * when that tab is the one being captured — never written to the account,
   * whose pair stays the default for rooms with no memory. A page that names no
   * room has nowhere else to keep it, so there it does go to the account. The
   * tab is the sender's, which the page cannot forge.
   */
  | { to: 'worker'; type: 'callPair'; languagePair: SessionLanguagePair }
  /**
   * Popup → worker: the reader picked this pair for the call at `url`; remember
   * it for that room. Answered with `{ remembered: boolean }` — false for a URL
   * that names no room — or `null` when storage refused the write.
   *
   * The popup does not write the memory itself: every write goes through the
   * worker's one queue, so two rooms picked at once both stay remembered
   * (`rememberRoomPair`). Nothing is reopened: the popup offers no pick while
   * its tab is being captured.
   */
  | { to: 'worker'; type: 'roomPair'; url: string; languagePair: SessionLanguagePair }
  /**
   * Overlay → worker: the reader dismissed the language-mismatch hint. It is
   * not shown again for the same pair while this capture lasts.
   */
  | { to: 'worker'; type: 'languageMismatch.dismiss' }
  /**
   * Overlay → worker: open the page that asks Chrome for the microphone. A
   * content script cannot open an extension page itself.
   */
  | { to: 'worker'; type: 'allowMicrophone' }
  /**
   * Any surface → worker: change how one language's translation is spoken.
   *
   * Apart from `settings` because a voice can change without anything else
   * reopening: volume is a gain in the offscreen document and the rest applies
   * from the next turn. `language` absent means the meeting's (the pair's
   * target); naming the outbound target edits the voice the other people hear.
   * `persist: false` applies the change live only, for a slider still being
   * dragged, so one drag is one account write rather than dozens.
   */
  | {
      to: 'worker';
      type: 'voice';
      patch: CaptureVoicePatch;
      persist: boolean;
      language?: LanguageCode;
    }
  /**
   * Any surface → worker: the voices this language can be spoken in, answered
   * with `TtsVoiceCatalog | null` (null: not signed in, or the API failed).
   * The worker asks because only it holds the token a content script must not.
   */
  | { to: 'worker'; type: 'voices'; language: LanguageCode }
  /**
   * Overlay → worker: open the Settings page, at this section if it names one.
   * A content script cannot open an extension page itself.
   */
  | { to: 'worker'; type: 'openSettings'; section?: string }
  /** Popup → worker: what is happening right now? */
  | { to: 'worker'; type: 'query' }
  /** Worker → offscreen: open the audio graph on this captured stream. */
  | {
      to: 'offscreen';
      type: 'begin';
      streamId: string;
      tabId: number;
      settings: CaptureSettings;
      /**
       * Whether this tab's page world carries the microphone patch.
       *
       * Decides where the outbound translation goes: into the meeting, or back
       * to the user alone. Answered by the worker asking Chrome, never by the
       * page claiming it.
       */
      patched: boolean;
      /**
       * The interface language, for the failures this document words. Handed
       * over because an offscreen document has no `chrome.storage` to read it.
       */
      locale: Locale;
      /**
       * Names this start, so the `capture.started` answering it can be told
       * from one answering an earlier start (`capture-start-window.ts`).
       */
      startId: number;
    }
  /**
   * Worker → offscreen: the running capture's voices changed. Both legs, so the
   * receiver never has to merge a partial: inbound applies speak, voice, gender
   * and speed from its next turn and volume at once; outbound takes its voice
   * and speed.
   */
  | {
      to: 'offscreen';
      type: 'voice';
      voice: CaptureVoice;
      outboundVoice: CaptureSettings['outboundVoice'];
    }
  /** Worker → offscreen: tear the audio graph down. */
  | { to: 'offscreen'; type: 'end' }
  /**
   * Worker → offscreen: say again what you are doing.
   *
   * The worker is a service worker and Chrome ends it after ~30 seconds without
   * a message; the offscreen document keeps its audio graph either way. A quiet
   * meeting is enough for the worker to die mid-capture, and it restarts holding
   * `capturing: false` — which the overlay would then believe, and take the
   * recording indicator down while the recording continued. Capture status is
   * otherwise only ever pushed on an event (start, error, mute, end), so there
   * would be nothing to correct it until the next one.
   *
   * Asked on worker start, and only when an offscreen document already exists.
   */
  | { to: 'offscreen'; type: 'status.query' }
  /**
   * Offscreen → worker → content → page: speak this, or stop speaking.
   *
   * Relayed rather than sent directly because an offscreen document may only use
   * `chrome.runtime`, and the page's own world has no extension APIs at all.
   */
  | { to: 'worker'; type: 'outbound.command'; command: OutboundCommand }
  | { to: 'content'; type: 'outbound.command'; command: OutboundCommand }
  /**
   * Page → content → worker → offscreen: the meeting client muted us.
   *
   * The one thing only the page can see. Treated as muted whenever the answer is
   * missing, because the failure that matters is translating speech the user
   * believes is private.
   */
  | { to: 'worker'; type: 'outbound.transmitting'; transmitting: boolean }
  | { to: 'offscreen'; type: 'outbound.transmitting'; transmitting: boolean }
  /**
   * Offscreen → worker: the token a capture opens its sockets with, renewed.
   *
   * Asked rather than read because `chrome.storage` does not exist in an offscreen
   * document. Answered with `string | null`, and only to a sender with no tab
   * (see `offscreen-request-handler.ts`).
   */
  | { to: 'worker'; type: 'capture.token' }
  /** Offscreen → worker: the saved AI Context's hints, as `TranslationHints | null`. */
  | { to: 'worker'; type: 'capture.hints'; contextId?: string }
  /**
   * Offscreen → worker: the server thinks the meeting is speaking the other
   * language of its declared pair (`server.language.mismatch`, asked for on the
   * meeting's leg only). Forwarded to the overlay as a hint; never acted on.
   */
  | { to: 'worker'; type: 'languageMismatch'; hint: LanguageMismatchHint }
  /** Offscreen → worker: how it is going, forwarded to popup and overlay. */
  | { to: 'worker'; type: 'status'; status: CaptureStatus }
  /**
   * Offscreen → worker: the start `begin` named by `startId` finished, running
   * (`ok`) or failed. Sent once per `begin`, unlike `status`, which any live
   * capture sends whenever something changes — including the capture a start
   * is replacing.
   */
  | { to: 'worker'; type: 'capture.started'; startId: number; ok: boolean }
  /**
   * Offscreen → worker → content: the whole transcript for the overlay.
   *
   * The whole set in one message, not a message per line. Partials arrive several
   * times a second per turn, and with three turns in flight a message per line meant
   * ~100 messages a second, each triggering a full rebuild of the overlay list inside
   * the meeting tab.
   */
  | { to: 'worker'; type: 'transcript'; lines: TranscriptLine[] }
  /** Worker → content: render this state. */
  | { to: 'content'; type: 'render'; state: OverlayState }
  /**
   * Worker → content: open the overlay's panel, whatever it is showing.
   *
   * Separate from `render` so a surface asking to see the panel — the popup's
   * "Show translation panel" — does not have to send a state it does not own.
   * Only ever opens: collapsing is the reader's own act, on the page.
   */
  | { to: 'content'; type: 'expand' };

/**
 * Failures, kept apart by which of them failed.
 *
 * One field for all of them loses the only thing worth knowing. The two
 * legs run on two sockets and either can die alone: a dropped outbound
 * socket leaves the meeting perfectly translated INTO the user's language while
 * nothing they say reaches anyone, and a single string cannot say that.
 *
 * Each slot has exactly one writer, because a writer clears its own slot by
 * replacing it, and two writers to one slot erase each other's message:
 *
 * - `capture` — the worker: a tab that cannot be captured at all.
 * - `inbound`, `outbound` — the offscreen document, which reports both in every
 *   status push (see `CaptureStatus.errors`).
 * - `relay` — the worker: the outbound audio cannot be handed to the meeting
 *   page, or the page could not be prepared for the patched microphone. Both
 *   are about the user's microphone reaching the meeting, so it renders with the
 *   same prefix as `outbound`, but it lives apart so a status push cannot wipe it.
 */
interface LegErrors {
  capture?: string;
  inbound?: string;
  outbound?: string;
  relay?: string;
}

/** What the capture side is doing, in the words the popup shows. */
export interface CaptureStatus {
  capturing: boolean;
  /** What the outbound leg is doing, or `off` when it is not running. */
  outbound: OutboundState;
  /**
   * Present when something went wrong, per leg.
   *
   * Merged by the receiver rather than assigned: a report about one leg
   * carries nothing about the other, and overwriting would erase a live failure
   * every time the healthy leg said anything.
   */
  errors: Omit<LegErrors, 'capture' | 'relay'>;
  /** Turns waiting to be heard. Non-zero means the translation is behind. */
  backlogTurns: number;
  /**
   * Times the echo microphone heard the INBOUND translation while it played.
   *
   * Inbound only, deliberately. With the outbound leg monitoring through
   * the same loudspeakers, that microphone also hears the user's own translation
   * coming back — counting both would merge two different measurements into one
   * number that means neither.
   */
  echoEvents: number;
}

/**
 * The server's hint that the meeting seems to be in its pair's other language:
 * `detected` is what the recent turns were identified as, `languagePair` the
 * pair the capture declared and is still translating.
 */
export interface LanguageMismatchHint {
  detected: LanguageCode;
  languagePair: LanguagePair;
}

/** One turn on screen. `final` lines stay; the rest are replaced as they grow. */
export interface TranscriptLine {
  sessionId: string;
  sourceText: string;
  targetText: string;
  final: boolean;
  /**
   * Who said it: the meeting, or the person running the extension.
   *
   * Not decoration. With both legs running, the transcript interleaves two
   * conversations that are translations of each other, and without a side the
   * reader cannot tell a sentence they said from a sentence said to them.
   */
  origin: 'them' | 'me';
  /**
   * Said in the language it would have been translated into, so `targetText`
   * holds the words as spoken. The overlay prints them once rather than twice.
   */
  inTarget?: true;
  /**
   * The language the turn was said in, when it is known: the pair's source on a
   * declared pair, what the server identified on an auto-detected one, and
   * absent while a detected turn is still undecided. The overlay labels the
   * line with it.
   */
  language?: LanguageCode;
  /**
   * When this turn was first seen, in epoch ms. Fixed for the line's life, so a
   * timestamp shown beside it does not move as the line grows or re-renders.
   */
  at: number;
}

export interface OverlayState {
  /**
   * Whether the meeting's audio is being captured right now.
   *
   * The overlay shows this for as long as it is true and offers no way to hide it.
   * Everyone in a meeting is being recorded by this feature, and only the person
   * running it knows — an indicator that can be dismissed is not an indicator.
   */
  capturing: boolean;
  lines: TranscriptLine[];
  /** What the outbound leg is doing. `off` while capture is not running. */
  outbound: OutboundState;
  errors: LegErrors;
  /**
   * Whether this tab carries the page-world microphone patch.
   *
   * A page loaded before the patch was registered cannot be given it
   * retroactively, and nothing about that is visible to the user unless it is
   * said. False while outbound is on means their speech is being translated for
   * them alone.
   */
  patched?: boolean;
  /**
   * The keyboard shortcut Chrome assigned to the toggle command, if it assigned one.
   *
   * Carried here because the overlay needs it and cannot ask: `chrome.commands` is
   * not available to content scripts. `undefined` means no binding — the overlay
   * then points at the context menu instead of printing a key nobody can press.
   */
  shortcut?: string;
  /**
   * What the overlay's own language pair and voice controls should show.
   *
   * Sent from the worker because the overlay must not read storage itself: the two
   * surfaces that can change these — this one and the popup — would otherwise drift
   * apart until the page reloaded. To the captured tab, the pair (and its voices)
   * is the one the running call is on, which may be its room's rather than the
   * account's; to any other tab, the account's default, which the panel shows
   * beneath the room's own remembered pair when there is one.
   */
  settings?: Pick<CaptureSettings, 'languagePair' | 'voice' | 'outbound'>;
  /**
   * The server's language-mismatch hint for the running capture, until the
   * reader switches or dismisses it. Only ever present while capturing.
   */
  languageMismatch?: LanguageMismatchHint;
  /**
   * Whether Chrome has granted this extension the microphone, as the worker
   * last read it. The overlay cannot ask — its `navigator.permissions` answers
   * for the meeting's origin — and needs it to say why the reader's own leg
   * would be silent. Absent when it could not be read.
   */
  microphone?: PermissionState;
  /**
   * Whether this browser holds a session, so the overlay offers Start or Sign in.
   *
   * A yes or no, never the token: the overlay lives inside the meeting page, and
   * nothing a content script holds is out of that page's reach for long. Read from
   * whether an access token is stored, not from asking the API — a revoked token
   * still reads as signed in until a refresh fails and clears it, and the capture
   * reports that case on its own. `undefined` means not known yet and is shown as
   * signed in: the old behaviour, which at worst leads to that same report.
   */
  signedIn?: boolean;
  /**
   * Open the panel on this render. Sent once, by the worker refusing a shortcut
   * or menu start while signed out, so the reason and the way in are on screen
   * rather than behind a collapsed pill. Never part of the published state.
   */
  expand?: boolean;
  /**
   * When the running capture began, in epoch ms (`Date.now()` in the worker), so
   * the overlay and the popup can show how long the meeting has been captured.
   *
   * Absent whenever it is not known — not capturing, or a capture the worker
   * found already running after a restart, whose start nothing recorded. The
   * overlay then shows the indicator without a timer rather than a wrong one.
   */
  capturingSince?: number;
}

/** Narrow an incoming message to the ones this context is meant to handle. */
export function forContext<T extends ExtensionMessage['to']>(
  message: unknown,
  to: T,
): Extract<ExtensionMessage, { to: T }> | null {
  if (typeof message !== 'object' || message === null) return null;
  const candidate = message as { to?: unknown };
  if (candidate.to !== to) return null;
  return message as Extract<ExtensionMessage, { to: T }>;
}
