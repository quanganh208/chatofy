/**
 * The realtime translation client, shared by every app that opens
 * `/ws/translate`.
 *
 * Extracted from `apps/web` rather than copied into the extension. The reason is
 * recorded in the code it wraps: `SpeechGate.push()` returns `isSpeech` so that
 * `CapturePump` does not re-derive the threshold, because "two copies of the
 * threshold would drift". The same argument applies one level up — two copies of
 * the whole turn-taking policy would drift, and the policy is where this project's
 * most expensive defects have lived.
 *
 * There used to be a second, single-turn reducer in `apps/web` — one `liveText`
 * for a whole conversation, cleared on any turn's end. It was deliberately kept
 * out of this package, because sharing it would have forced a branch inside it on
 * how many turns exist. It is gone now that the web page runs turns concurrently;
 * `turn-keyed-transcript.ts` here is what both clients use.
 */

export { ConversationSession } from './conversation/conversation-session.js';
export type {
  ConversationRuntimeOptions,
  ConversationSessionDeps,
  ConversationSessionListeners,
} from './conversation/conversation-session.js';
// Every failure reported through `onError` carries a stable code; the message is
// English for logs. Apps map the code to their own copy.
export {
  REALTIME_CLIENT_ERROR_CODES,
  RealtimeClientError,
  type RealtimeClientErrorCode,
  type RealtimeErrorCause,
} from './realtime-error.js';
export type { ConversationStatus } from './conversation/conversation-status.js';
// What a pause records, and the one rule that reads it: a turn's offset and the
// conversation's duration both leave out the paused time before the instant
// they are measured at.
export { pausedMsBefore, type PauseInterval } from './conversation/pause-intervals.js';
export { TranslateSocket, translateSocketUrl } from './transport/translate-socket.js';
export type { TranslateSocketHandlers } from './transport/translate-socket.js';

// The playback leaf, for a caller whose output device is not this machine's
// loudspeakers. `PlaybackSink` is the contract `ConversationSession.deps
// .createPlaybackSink` accepts; `PcmPlaybackQueue` is the implementation that
// schedules on a Web Audio clock, exported so a sink living in another context
// can reuse the scheduling rather than growing a second copy of it.
export { MEETING_START_CUSHION_S, PcmPlaybackQueue } from './audio/pcm-playback-queue.js';
export type { PlaybackDestination } from './audio/pcm-playback-queue.js';
export type { PlaybackSink } from './audio/ordered-playback.js';
// The same leaf for a caller whose audio goes to OTHER people: it hands each
// chunk over as it arrives and keeps only the drain bookkeeping on a clock.
export { RelayPlaybackSink } from './audio/relay-playback-sink.js';
export type { RelayPlaybackSinkDeps } from './audio/relay-playback-sink.js';
// A recorder that pushes Float32 buffers (React Native), presented to the
// session as the Web Audio graph it expects, at the block size web captures in.
export { pushedCaptureDeps } from './audio/pushed-pcm-capture.js';
export type { CaptureDeps, PushedPcmSource } from './audio/pushed-pcm-capture.js';

// The tuning every hands-free cascade client runs on: /translate and both
// conference speaker legs. A caller overrides a field by spreading it.
export {
  CASCADE_MAX_IN_FLIGHT,
  CASCADE_MAX_UTTERANCE_MS,
  CASCADE_RUNTIME_OPTIONS,
  CASCADE_STREAM_COMMITTED,
  cascadeRuntimeFor,
} from './conversation/cascade-runtime-options.js';

// A meeting speaker's translation: the /translate cascade, relayed into the
// room as `conference.translation.broadcast` envelopes. Web and mobile only
// wire it to their platform.
export {
  CONFERENCE_LEG_RUNTIME_OPTIONS,
  createConferenceCascadeLeg,
} from './conference/conference-cascade-leg.js';
export type {
  ConferenceCascadeLeg,
  ConferenceCascadeLegOptions,
  ConferenceLegEndReason,
  ConferenceLegVoice,
} from './conference/conference-cascade-leg.js';

// The wire's audio encoding: 16 kHz PCM16 up, base64 frames both ways.
export {
  base64ToPcm16,
  downsampleToPcm16,
  pcm16Rms,
  pcm16ToBase64,
} from './audio/pcm-resampler.js';

// The transcript, keyed by turn so several can be spoken at once. Every client
// uses it; see the note at the top of this file for the one it replaced.
export {
  blockKey,
  initialTurnKeyedTranscript,
  liveTurnsInOrder,
  turnKeyedTranscriptReducer,
} from './state/turn-keyed-transcript.js';
export type {
  BlockTranslation,
  CapturesBySession,
  LiveTurn,
  TurnCapture,
  TurnKeyedAction,
  TurnKeyedTranscript,
  UnheardBySession,
  UnheardReason,
} from './state/turn-keyed-transcript.js';

// One utterance the length ceiling split into several turns, shown as one block.
// Display only: the turns, their translations, and every measurement stay as
// they were.
export {
  blocksToRetranslate,
  groupIsRepaired,
  groupRawSourceText,
  groupSourceText,
  groupTranslation,
  groupTurnsForDisplay,
  turnTargetLanguage,
} from './state/display-groups.js';
export type { DisplayGroup } from './state/display-groups.js';

// Who is in the conversation, and who said each turn. Session-scoped labels
// rather than identities: nothing here is persisted or linked to an account, and
// a reset drops all of it.
export {
  attributionFor,
  canRemoveSpeaker,
  isHumanTouched,
  isRendered,
  speakerFor,
  MAX_SPEAKERS,
  UNATTRIBUTED,
} from './state/speaker-roster.js';
export type {
  AttributionOrigin,
  AttributionsBySession,
  SessionSpeaker,
  TurnAttribution,
} from './state/speaker-roster.js';

// How the labelling actually went. Derived from the state above rather than
// counted alongside it, and it never leaves the browser.
// The enrolment path. Still exported, and no longer wired into the reducer:
// `auto-attribution.ts` replaced it there, because a suggester that can only
// speak once somebody has confirmed a turn cannot start a conversation it is
// meant to label without being asked. Kept rather than deleted so a caller that
// wants enrolment can still have it, and so removing it is a deliberate release
// decision rather than a side effect of this one.
//
// **When it goes.** Two of the three endings settle the question and this
// becomes dead weight exported from a public entry point: the replacement is
// judged good enough to keep, or no acoustic layer ships at all. It survives
// only the third — a decision to try a different acoustic axis, such as
// per-turn language ID or a fine-tune — because that reopens the
// enrolment-versus-online comparison this code is one side of.
//
// Stated here rather than cited: it used to point at a phase file, and that
// plan tree has been retired. A removal condition that lives in a document
// somebody can delete is not a condition, and `speaker-centroids.ts` is only
// still here because the last one was written that way.
//
// **Deleting it is now this line, the module, and its spec — nothing else.** It
// used to be more: `TurnEmbedding` and `EmbeddingsBySession` were declared inside
// that module and imported by the reducer, so a path nothing calls was still
// load-bearing for the path everything calls, and removing it meant a refactor
// first. They live in `turn-embedding.ts` now. Whoever acts on the condition
// above should be deciding whether enrolment is still worth keeping, not
// discovering a type it happens to own.
export { buildCentroids, suggestSpeaker, TAU_SUGGEST } from './state/speaker-centroids.js';
// Vectors as they arrive, shared by the reducer that holds them and the enrolment
// path that averages the confirmed ones. Owned by neither, on purpose.
export type { EmbeddingsBySession, TurnEmbedding } from './state/turn-embedding.js';
// Naming voices nobody enrolled. What the reducer now runs.
export {
  DEFAULT_AUTO_ATTRIBUTION,
  EMPTY_AUTO_ATTRIBUTION,
  isUsableConfig,
  observeVoice,
} from './state/auto-attribution.js';
export type {
  AutoAssignment,
  AutoAttributionConfig,
  AutoAttributionState,
  VoiceCluster,
} from './state/auto-attribution.js';
export { attributionStats, TAP_RATE_FLOOR } from './state/attribution-stats.js';
export type { AttributionStats, SuggestionOutcomes } from './state/attribution-stats.js';
// The finished conversation as history stores it: display blocks, not raw turns.
// Grouping happens HERE, before the upload, so what is stored is what was read.
//
// This replaced `toMinutesSourceTurns`, which projected the turns the minutes
// request used to CARRY. The API holds the transcript now, so the client names a
// conversation instead of sending one, and there is nothing left for that
// projection to feed. `minutesSourceTurnSchema` and its type stay exported from
// @chatofy/types — `minutes.service.ts` still builds this shape from the stored
// turns on the API side.
// `displayGroupOffsetMs` rides along because the LIVE screen needs the number
// the save is going to store: /translate marks each finished block with a
// timestamp and /history marks the same block read back, and they agree only by
// sharing this one rule.
export { displayGroupOffsetMs, toConversationTurns } from './state/conversation-turns.js';

// Revealing a live line a grapheme at a time, and morphing a revised line word by
// word: pure, clock-free engines that web drives on animation frames and the phone
// drives on its own. One implementation, so both pace and morph the same way.
export {
  REVEAL_DRAIN_FRACTION,
  REVEAL_EMA_WEIGHT,
  REVEAL_FLOOR_GRAPHEMES_PER_SECOND,
  REVEAL_HOLD_IDLE_RELEASE_MS,
  REVEAL_INTERVAL_MAX_MS,
  REVEAL_INTERVAL_MIN_MS,
  REVEAL_MAX_GRAPHEMES_PER_FRAME,
  REVEAL_MIN_DRAIN_MS,
  backlog,
  createRevealState,
  needsFrame,
  retarget,
  settledAt,
  stepReveal,
  type RevealOptions,
  type RevealState,
} from './display/smooth-text-reveal.js';
export {
  applyMorphSteps,
  graphemes,
  morphSegments,
  morphSteps,
  type MorphSegment,
} from './display/text-morph-diff.js';
