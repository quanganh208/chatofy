// SttProvider contract — speech-to-text. Batch transcription is the required
// core (turn-based flow); streaming is an optional future path. Mirrors the
// TtsProvider shape (required batch method + optional stream method).
import type { AudioFormat, LanguageCode, ProviderConfig, StreamHandle } from './provider-types.js';

export interface SttProviderConfig extends ProviderConfig {
  apiKey?: string;
  model?: string;
}

/** Result of transcribing a complete utterance. */
export interface SttTranscriptResult {
  text: string;
  language: LanguageCode;
  /**
   * How much of the audio the backend's own speech detector measured as
   * speech, in ms — set only by a backend that ran one (the local sidecar,
   * when `minSpeechMs` was passed). Undefined from a backend that has no such
   * detector or from a local sidecar that predates the field.
   *
   * This is what lets a caller tell "the gate refused this turn" from "the
   * recognizer decoded and simply heard nothing": both produce an empty
   * `text`, and only this field says which. See `NoSpeechDetectedException`
   * in `apps/api/.../pipeline-translator.service.ts` for the one place the
   * distinction changes behaviour.
   */
  speechMs?: number;
  /**
   * Silence after each word of `text`, in ms — set only by a backend that
   * measured it from the audio (the local sidecar, for Vietnamese). One entry
   * per whitespace-separated word. A display restorer reads it to drop a full
   * stop where the speaker never paused.
   */
  pauses?: number[];
  /**
   * Silence before the first word, in ms — set with `pauses` and only with it.
   * Where a turn was cut out of continuous speech, the pause at the cut is
   * split between the end of one piece and the start of the next, so a caller
   * joining the pieces adds this to the previous piece's last pause.
   */
  leadPause?: number;
  /**
   * The same audio as heard by a second, independent recognizer — set only
   * when `alternates` was asked for and the backend has one for the language
   * (the local sidecar, for Vietnamese). Plain words with no marks, cased as
   * the backend cases `text`. A caller may let a model pick between these
   * words and `text`'s; nothing here replaces `text`.
   */
  alternates?: string[];
  /**
   * How long the backend held this answer waiting for the second recognizer
   * after the first had finished, in ms. Set only when `alternates` was asked
   * for and the backend measured the wait; it is a latency reading for the
   * turn's timeline, and never changes what the result says.
   */
  alternateWaitMs?: number;
  /**
   * How sure the backend is of `language`, in [0, 1] — set only on a result
   * whose language it IDENTIFIED (`identified: true`). `null` is the backend
   * saying it identified the language but has no confidence to report, which a
   * caller must read as "not sure", never as certain.
   */
  languageConfidence?: number | null;
  /**
   * Whether `language` was decided from the audio among the `candidates` asked
   * for, rather than echoed from the request. Set only when `candidates` were
   * sent. `false` means the turn was decoded in the declared language exactly as
   * without candidates — an older backend that ignored them, one with
   * identification switched off, or one that answered a language it was not
   * offered.
   */
  identified?: boolean;
  /**
   * How much speech the language decision heard, in ms — set only with
   * `identified: true`. An energy measure taken by the identifier itself, so
   * NOT {@link speechMs}, which is the Silero gate's count: a caller weighing
   * how far to trust `languageConfidence` on a short turn reads this one.
   */
  lidSpeechMs?: number;
}

/** Streaming partial/final transcript event (future realtime path). */
export interface SttTranscriptEvent {
  text: string;
  isFinal: boolean;
  language: LanguageCode;
}

/** Per-utterance knobs a backend may honour, or ignore when it cannot. */
export interface SttTranscribeOptions {
  /**
   * Terms the recognizer is likely to get wrong, to bias decoding towards.
   *
   * The same list `TranslationHints.hotwords` carries to the translator, which
   * is deliberate rather than convenient: the field's whole premise is that the
   * recognizer mishears these words, so the recognizer is the first place it
   * should be spent. Passing it on to the translator as well covers the term the
   * biasing still misses.
   *
   * Optional for the backend, not for the caller: a provider that cannot bias
   * its decoder ignores this rather than failing, so a call site must not read a
   * silent pass-through as the terms having been applied.
   */
  hotwords?: string[];
  /**
   * Silero speech floor, in ms, below which the backend should answer an empty
   * transcript without decoding.
   *
   * Optional for the backend, exactly like {@link hotwords}: a provider that
   * cannot gate on speech ignores it rather than failing, and a
   * caller must not read the silent pass-through as the floor having been
   * applied. `0` or absent both mean "no floor" — the caller decides which of
   * the two it sends.
   */
  minSpeechMs?: number;
  /**
   * Ask for {@link SttTranscriptResult.alternates}: the turn decoded again by
   * a second recognizer, beside the first. For a FINISHED turn only — the
   * live re-reads would pay for a decode nobody reads. Ignored by a backend
   * that has no second recognizer, like the two fields above.
   */
  alternates?: boolean;
  /**
   * Languages this turn may be in, for the backend to choose between from the
   * audio. Honoured only with two or more; `language` stays the declared
   * fallback the turn is decoded in when the backend cannot choose. Ignored by
   * a backend that cannot identify languages — the result then says so with
   * `identified: false` rather than failing.
   */
  candidates?: LanguageCode[];
  /**
   * Called when the backend refused `candidates` because identification is not
   * switched on right now, before the turn is decoded again without them. Lets
   * the caller drop a cached "can identify" at once instead of waiting out its
   * refresh interval.
   */
  onIdentifyUnavailable?: () => void;
}

/** Per-clip knobs for {@link SttProvider.identify}. */
export interface SttIdentifyOptions {
  /**
   * Speech floor, in ms, below which the backend answers `language: null`
   * without identifying. `0` or absent means no floor.
   */
  minSpeechMs?: number;
}

/** Which of the candidates a clip is in, decided from the audio with no transcript. */
export interface SttIdentifyResult {
  /** The most probable candidate; `null` when the clip was under `minSpeechMs`. */
  language: LanguageCode | null;
  /** That candidate's probability among the candidates, in [0, 1]; set with `language`. */
  languageConfidence?: number;
  /** Speech the decision heard, ms, in the units of {@link SttTranscriptResult.lidSpeechMs}. */
  lidSpeechMs?: number;
  /** The speech gate's own count, ms; set only when `minSpeechMs` was sent. */
  speechMs?: number;
}

/**
 * What a backend reports serving, split by whether the registry names it.
 *
 * `unknown` carries the tags the backend sent that name NO registry language —
 * raw, for the caller to report. The provider does not log them itself: it is
 * asked on a timer, and only the caller can remember what it already said.
 */
export interface ServedLanguages {
  /** Registry languages served, de-duplicated. Never empty on a resolved call. */
  known: readonly LanguageCode[];
  /** Tags the backend reported that the registry does not know, de-duplicated. */
  unknown: readonly string[];
  /**
   * Registry languages the backend can tell apart in audio right now, for
   * `SttTranscribeOptions.candidates`. Absent from a backend that cannot
   * identify languages at all, or that did not say — both mean "none".
   */
  identifiable?: readonly LanguageCode[];
}

export interface SttProvider {
  readonly name: string;
  /** Batch transcription of a complete utterance — the turn-based core. */
  transcribe(
    audio: Uint8Array,
    mimeType: string,
    language: LanguageCode,
    options?: SttTranscribeOptions,
  ): Promise<SttTranscriptResult>;
  /**
   * Which registry languages this backend can actually recognise right now.
   *
   * OPTIONAL, and its absence is meaningful: a cloud provider with no
   * per-language restriction implements nothing here, and is therefore never
   * the reason a turn is refused — parity between a backend and the registry
   * is ⊆, not =. A provider that DOES implement this (the local sidecar) may
   * reject the call itself when it cannot answer right now (unreachable, or
   * deployed before this existed); a caller must treat that the same as "no
   * restriction known" rather than as "serves nothing".
   */
  supportedLanguages?(): Promise<ServedLanguages>;
  /**
   * Which of `candidates` (two or more) a clip is in, without transcribing it.
   *
   * OPTIONAL: a backend without it answers the same question through
   * `transcribe` with `candidates`, at the cost of a decode. An implementing
   * backend may still reject with a `ProviderResponseError` whose status says it
   * cannot answer right now — 404 or 405 from a deployment that predates the
   * method, 409 while identification is switched off — and a caller wanting
   * the language anyway reads those as "ask another way", not as a failure.
   */
  identify?(
    audio: Uint8Array,
    mimeType: string,
    candidates: readonly LanguageCode[],
    options?: SttIdentifyOptions,
  ): Promise<SttIdentifyResult>;
  /** Optional streaming variant — partials delivered via callback. */
  startStream?(
    language: LanguageCode,
    audioFormat: AudioFormat,
    onTranscript: (event: SttTranscriptEvent) => void,
  ): Promise<StreamHandle>;
  pushAudio?(handle: StreamHandle, chunk: Uint8Array): Promise<void>;
}
