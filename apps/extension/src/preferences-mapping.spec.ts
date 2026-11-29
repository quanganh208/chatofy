import {
  defaultUserPreferences,
  languagePairOf,
  type SessionLanguagePair,
  type UserPreferences,
} from '@chatofy/types';
import { describe, expect, it } from 'vitest';
import {
  parseVoicePatch,
  patchFromSynced,
  syncedFieldsOf,
  withVoicePatch,
} from './preferences-mapping';

const base = (): UserPreferences => {
  const prefs = defaultUserPreferences('en');
  return { ...prefs, pairs: { ...prefs.pairs, extension: languagePairOf('en', 'vi') } };
};

const RESOLVED_DEFAULT = { speak: true, gender: 'female', speed: 1, volume: 1 } as const;

describe('syncedFieldsOf', () => {
  it('reads the extension pair, both legs voices and the context', () => {
    const prefs: UserPreferences = {
      ...base(),
      contextId: 'ctx-1',
      voices: {
        vi: { gender: 'male', voice: 'vi-2', speed: 1.25, speak: false, volume: 0.5 },
        en: { gender: 'female', speed: 0.75 },
      },
    };
    expect(syncedFieldsOf(prefs)).toEqual({
      languagePair: { source: 'en', target: 'vi' },
      voice: { speak: false, gender: 'male', voice: 'vi-2', speed: 1.25, volume: 0.5 },
      // The user speaks Vietnamese and is heard in English.
      outboundVoice: { gender: 'female', speed: 0.75, volume: 1 },
      contextId: 'ctx-1',
    });
  });

  it('falls back to the default voice and no context', () => {
    const fields = syncedFieldsOf(base());
    expect(fields.voice).toEqual(RESOLVED_DEFAULT);
    expect(fields.outboundVoice).toEqual({ gender: 'female', speed: 1, volume: 1 });
    expect(fields.contextId).toBeUndefined();
  });

  it('reads the outbound voice of the other identifiable language for a detect pair', () => {
    const prefs: UserPreferences = {
      ...base(),
      pairs: { ...base().pairs, extension: { source: 'detect', target: 'en' } },
      voices: { vi: { gender: 'male' } },
    };
    const fields = syncedFieldsOf(prefs);
    expect(fields.languagePair).toEqual({ source: 'detect', target: 'en' });
    expect(fields.outboundVoice.gender).toBe('male');
  });

  // Stored by some other client; this build cannot offer detect into Chinese.
  it('reads a detect pair into a target it cannot detect into as a declared one', () => {
    const prefs: UserPreferences = {
      ...base(),
      pairs: { ...base().pairs, extension: { source: 'detect', target: 'zh' } },
    };
    expect(syncedFieldsOf(prefs).languagePair.source).not.toBe('detect');
  });
});

describe('patchFromSynced', () => {
  it('writes a changed pair to the extension surface only', () => {
    expect(patchFromSynced(base(), { languagePair: languagePairOf('vi', 'en') })).toEqual({
      pairs: { extension: { source: 'vi', target: 'en' } },
    });
  });

  it('writes a detect pair as chosen', () => {
    expect(patchFromSynced(base(), { languagePair: { source: 'detect', target: 'vi' } })).toEqual({
      pairs: { extension: { source: 'detect', target: 'vi' } },
    });
  });

  it('refuses a pair the registry does not hold', () => {
    expect(() =>
      patchFromSynced(base(), {
        languagePair: { source: 'xx', target: 'vi' } as unknown as SessionLanguagePair,
      }),
    ).toThrow();
  });

  it('writes a voice against the target of the pair being set', () => {
    expect(
      patchFromSynced(base(), {
        languagePair: languagePairOf('vi', 'en'),
        voice: { gender: 'male' },
      }),
    ).toEqual({
      pairs: { extension: { source: 'vi', target: 'en' } },
      voices: { en: { gender: 'male' } },
    });
  });

  it('touches only voices[target], and only the fields that changed', () => {
    const prefs: UserPreferences = {
      ...base(),
      voices: { vi: { gender: 'male', speed: 1.5 }, en: { gender: 'female' } },
    };
    const patch = patchFromSynced(prefs, {
      voice: { gender: 'male', speed: 1.25, volume: 0.3, speak: false, voice: 'vi-1' },
    });
    expect(patch).toEqual({
      voices: { vi: { speed: 1.25, volume: 0.3, speak: false, voice: 'vi-1' } },
    });
    expect(Object.keys(patch!)).toEqual(['voices']);
  });

  it('writes the voice of the language it names, such as the outbound one', () => {
    expect(patchFromSynced(base(), { voice: { speed: 1.5 }, voiceLanguage: 'en' })).toEqual({
      voices: { en: { speed: 1.5 } },
    });
  });

  it('clears a stored token with voice: null, and sends nothing when none is stored', () => {
    const withToken: UserPreferences = { ...base(), voices: { vi: { voice: 'vi-1' } } };
    expect(patchFromSynced(withToken, { voice: { voice: null } })).toEqual({
      voices: { vi: { voice: null } },
    });
    expect(patchFromSynced(base(), { voice: { voice: null } })).toBeNull();
  });

  // The defaults an absent entry reads as are what is stored, as far as a change
  // is concerned: choosing them again is not a change.
  it('returns null for a voice equal to what is stored or defaulted', () => {
    const prefs: UserPreferences = { ...base(), voices: { vi: { gender: 'male' } } };
    expect(patchFromSynced(prefs, { voice: { gender: 'male' } })).toBeNull();
    expect(patchFromSynced(base(), { voice: { ...RESOLVED_DEFAULT } })).toBeNull();
  });

  // A pair change beside an unchanged voice must not copy the old target's voice
  // onto the new one.
  it('leaves voices alone when the voice equals what is stored for the new target', () => {
    const prefs: UserPreferences = { ...base(), voices: { vi: { gender: 'male' } } };
    expect(
      patchFromSynced(prefs, {
        languagePair: languagePairOf('vi', 'en'),
        voice: { gender: 'female' },
      }),
    ).toEqual({ pairs: { extension: { source: 'vi', target: 'en' } } });
  });

  it('sets and clears the context', () => {
    expect(patchFromSynced(base(), { contextId: 'ctx-1' })).toEqual({ contextId: 'ctx-1' });
    const withContext: UserPreferences = { ...base(), contextId: 'ctx-1' };
    expect(patchFromSynced(withContext, { contextId: undefined })).toEqual({ contextId: null });
    expect(patchFromSynced(withContext, { contextId: 'ctx-1' })).toBeNull();
  });

  it('returns null when nothing changes', () => {
    expect(patchFromSynced(base(), {})).toBeNull();
    expect(patchFromSynced(base(), { languagePair: languagePairOf('en', 'vi') })).toBeNull();
  });
});

describe('parseVoicePatch', () => {
  it('keeps every valid field and drops each invalid one on its own', () => {
    expect(
      parseVoicePatch({ gender: 'male', speed: 9, volume: 0.5, speak: 'yes', voice: 'v1' }),
    ).toEqual({ gender: 'male', volume: 0.5, voice: 'v1' });
  });

  it('keeps voice: null, which clears the token', () => {
    expect(parseVoicePatch({ voice: null })).toEqual({ voice: null });
  });

  it('is null when nothing survives', () => {
    expect(parseVoicePatch({ speed: 0.1 })).toBeNull();
    expect(parseVoicePatch('male')).toBeNull();
    expect(parseVoicePatch(null)).toBeNull();
  });
});

describe('withVoicePatch', () => {
  it('applies a patch and drops a cleared token', () => {
    expect(
      withVoicePatch({ ...RESOLVED_DEFAULT, voice: 'v1' }, { voice: null, speed: 1.5 }),
    ).toEqual({ ...RESOLVED_DEFAULT, speed: 1.5 });
  });

  it('gives a voice without speak no speak field', () => {
    expect(withVoicePatch({ gender: 'female', speed: 1, volume: 1 }, { speak: false })).toEqual({
      gender: 'female',
      speed: 1,
      volume: 1,
    });
  });
});
