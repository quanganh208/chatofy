import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DEFAULT_VOICE_GENDER, defaultUserPreferences } from '@chatofy/types';
import {
  genderPatch,
  languageVoiceFrom,
  speakPatch,
  voicePatch,
} from './language-voice-preferences.ts';

describe('languageVoiceFrom', () => {
  it('reads a language with nothing stored as spoken, default gender, default voice', () => {
    assert.deepEqual(languageVoiceFrom(defaultUserPreferences(), 'zh'), {
      speak: true,
      gender: DEFAULT_VOICE_GENDER,
      voice: undefined,
    });
  });

  it('reads each language on its own', () => {
    const preferences = {
      ...defaultUserPreferences(),
      voices: { en: { speak: false, gender: 'male' as const, voice: 'v1' } },
    };
    assert.deepEqual(languageVoiceFrom(preferences, 'en'), {
      speak: false,
      gender: 'male',
      voice: 'v1',
    });
    assert.equal(languageVoiceFrom(preferences, 'vi').speak, true);
  });
});

describe('patches', () => {
  it('name one language and only the changed fields', () => {
    assert.deepEqual(speakPatch('vi', false), { voices: { vi: { speak: false } } });
    assert.deepEqual(voicePatch('en', 'v2'), { voices: { en: { voice: 'v2' } } });
  });

  it('send a cleared voice as null, so the stored token does not come back', () => {
    assert.deepEqual(voicePatch('en', undefined), { voices: { en: { voice: null } } });
    assert.deepEqual(genderPatch('en', 'female'), {
      voices: { en: { gender: 'female', voice: null } },
    });
  });
});
