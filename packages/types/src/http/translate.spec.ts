import { describe, expect, it } from 'vitest';
import {
  ttsVoiceCatalogSchema,
  voicePreviewRequestSchema,
  voicePreviewResponseSchema,
} from './translate.js';

describe('ttsVoiceCatalogSchema', () => {
  it('reads a catalog with and without the speed capability', () => {
    const voice = { token: '3', label: 'Mai', gender: 'female' };
    expect(ttsVoiceCatalogSchema.parse({ voices: [voice], speedAdjustable: false })).toEqual({
      voices: [voice],
      speedAdjustable: false,
    });
    // An older API omits the field; it stays absent rather than defaulting.
    expect(ttsVoiceCatalogSchema.parse({ voices: [] })).toEqual({ voices: [] });
  });

  it('refuses a voice with an unknown gender', () => {
    expect(
      ttsVoiceCatalogSchema.safeParse({ voices: [{ token: '1', label: 'X', gender: 'robot' }] })
        .success,
    ).toBe(false);
  });
});

describe('voicePreviewRequestSchema', () => {
  it('takes a language and gender, with an optional voice and speed', () => {
    expect(voicePreviewRequestSchema.safeParse({ language: 'vi', gender: 'female' }).success).toBe(
      true,
    );
    expect(
      voicePreviewRequestSchema.safeParse({
        language: 'en',
        voice: 'af_heart',
        gender: 'male',
        speed: 1.25,
      }).success,
    ).toBe(true);
  });

  it('refuses caller text, so the route cannot synthesize arbitrary input', () => {
    expect(
      voicePreviewRequestSchema.safeParse({ language: 'vi', gender: 'female', text: 'hello' })
        .success,
    ).toBe(false);
  });

  it('refuses an unknown language, an out-of-range speed and an oversized token', () => {
    expect(voicePreviewRequestSchema.safeParse({ language: 'fr', gender: 'female' }).success).toBe(
      false,
    );
    expect(
      voicePreviewRequestSchema.safeParse({ language: 'vi', gender: 'female', speed: 3 }).success,
    ).toBe(false);
    expect(
      voicePreviewRequestSchema.safeParse({
        language: 'vi',
        gender: 'female',
        voice: 'x'.repeat(65),
      }).success,
    ).toBe(false);
    expect(
      voicePreviewRequestSchema.safeParse({ language: 'vi', gender: 'female', voice: '' }).success,
    ).toBe(false);
  });
});

describe('voicePreviewResponseSchema', () => {
  it('names its audio fields like the translate response', () => {
    expect(
      voicePreviewResponseSchema.safeParse({ audioBase64: 'UklGRg==', audioMimeType: 'audio/wav' })
        .success,
    ).toBe(true);
    expect(
      voicePreviewResponseSchema.safeParse({ audioBase64: '', audioMimeType: 'audio/wav' }).success,
    ).toBe(false);
  });
});
