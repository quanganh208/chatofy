// Translate HTTP contracts — schema-first. Turn-based (record full utterance →
// POST → response) voice translation. Audio travels as base64 inside the standard
// ApiResponse<T> envelope. Language pairs come from the language registry.
import { z } from 'zod';
import { languageCodeSchema, languagePairSchema } from '../domain/languages.js';
import { voiceGenderSchema, DEFAULT_VOICE_GENDER } from '../domain/transcript.js';
import { PREFERENCES_LIMITS } from './preferences.js';

/** POST /translate request body. */
export const translateRequestSchema = z.object({
  /** Base64-encoded recorded audio bytes (no data-url prefix). */
  audioBase64: z.string().min(1),
  /** MIME type of the recorded audio, e.g. "audio/webm". */
  audioMimeType: z.string().min(1),
  /** Which language is spoken and which it is translated into. Omitted means `DEFAULT_LANGUAGE_PAIR`. */
  languagePair: languagePairSchema.optional(),
  /**
   * The removed `${source}_to_${target}` string, refused rather than stripped.
   * `languagePair` is optional, so a caller still sending only this would
   * otherwise be translated vi→en whatever it asked for, with nothing to say so.
   */
  direction: z
    .never({ error: 'direction was removed; send languagePair: { source, target }' })
    .optional(),
  /**
   * Which voice speaks the translation. Applies to whichever language the
   * pair translates into — both engines have a voice for each gender.
   */
  voiceGender: voiceGenderSchema.default(DEFAULT_VOICE_GENDER),
  /**
   * Speaking rate for the synthesized translation, 0.5–2.
   *
   * Mirrors the WebSocket contract deliberately: two public surfaces that accept
   * the same turn should not disagree about what a turn can be configured with.
   *
   * CLAMPED rather than validated, for the same reason as on the socket — and
   * additionally because the value ends up at a sidecar that has no auth of its
   * own and serializes all synthesis behind one lock, where an extreme rate is a
   * denial of service rather than a bad request. That service bounds it too.
   *
   * `.optional()`, so no existing caller changes: `z.infer` is the OUTPUT type,
   * where a `.default()` field would be required in TypeScript.
   */
  speed: z
    .number()
    .catch(1)
    .transform((value) => Math.min(2, Math.max(0.5, value)))
    .optional(),
  // `voiceOutput` is deliberately NOT mirrored here, and the asymmetry is the
  // point rather than an oversight. On the socket, turning speech off means some
  // events simply do not arrive. Here, synthesized audio is a REQUIRED field of
  // the response — so the same option would either make that field empty, which
  // every existing caller would read as a synthesis failure, or force a second
  // response shape. That is a contract decision this endpoint has not needed to
  // make: nothing calls it without wanting the audio.
});
export type TranslateRequest = z.infer<typeof translateRequestSchema>;

/** POST /translate success payload (inner data of the response envelope). */
export const translateResponseSchema = z.object({
  /** Recognised transcript, in the pair's source language. */
  sourceText: z.string(),
  /** Translation, in the pair's target language. */
  targetText: z.string(),
  /** Base64-encoded synthesized target-language audio (no data-url prefix). */
  audioBase64: z.string(),
  /** MIME type of the returned audio, e.g. "audio/mpeg". */
  audioMimeType: z.string(),
});
export type TranslateResponse = z.infer<typeof translateResponseSchema>;

/**
 * One voice the running speech backend offers.
 *
 * `token` is opaque — an integer id to one engine, a preset name to another — and
 * is only ever echoed back to the server. Nothing here may interpret it.
 */
export const ttsVoiceSchema = z.object({
  token: z.string(),
  label: z.string(),
  gender: voiceGenderSchema,
});
export type TtsVoice = z.infer<typeof ttsVoiceSchema>;

/** `GET /translate/voices?language=xx` success payload. */
export const ttsVoiceCatalogSchema = z.object({
  voices: z.array(ttsVoiceSchema),
  // OPTIONAL, not defaulted. Absent means an API build that predates this
  // field, which a client cannot read as either `true` or `false` — that
  // would be asserting a capability nobody reported. A client treats absent as
  // "unknown" and keeps the rate control visible, rather than hiding one on an
  // engine that has honoured it the whole time.
  speedAdjustable: z.boolean().optional(),
});
export type TtsVoiceCatalog = z.infer<typeof ttsVoiceCatalogSchema>;

/**
 * `POST /translate/voices/preview` request body: hear a voice before choosing it.
 *
 * Carries no text on purpose. The server speaks a fixed sample sentence it owns
 * for each language, so this route cannot be used as a free speech synthesizer
 * for arbitrary input — which is what lets it stay uncharged.
 *
 * Strict, so a caller that tries to send `text` is told so instead of silently
 * hearing the sample.
 */
export const voicePreviewRequestSchema = z
  .object({
    /** The language the sample is spoken in. */
    language: languageCodeSchema,
    /** A token from the voice catalog; absent means the gender's default voice. */
    // Capped like the stored voice: a preview only ever plays a token the
    // reader could then save.
    voice: z.string().min(1).max(PREFERENCES_LIMITS.MAX_VOICE_TOKEN_CHARS).optional(),
    gender: voiceGenderSchema,
    /**
     * Speaking rate, 0.5–2. Validated rather than clamped, unlike a turn: a
     * preview mirrors a value the picker just offered, so anything outside the
     * range is a caller's bug worth surfacing.
     */
    speed: z
      .number()
      .min(PREFERENCES_LIMITS.MIN_SPEED)
      .max(PREFERENCES_LIMITS.MAX_SPEED)
      .optional(),
  })
  .strict();
export type VoicePreviewRequest = z.infer<typeof voicePreviewRequestSchema>;

/**
 * `POST /translate/voices/preview` success payload. Field names match
 * {@link translateResponseSchema}, so a client plays both through one path.
 */
export const voicePreviewResponseSchema = z.object({
  /** Base64-encoded synthesized sample (no data-url prefix). */
  audioBase64: z.string().min(1),
  /** MIME type of the returned audio, e.g. "audio/wav". */
  audioMimeType: z.string().min(1),
});
export type VoicePreviewResponse = z.infer<typeof voicePreviewResponseSchema>;
