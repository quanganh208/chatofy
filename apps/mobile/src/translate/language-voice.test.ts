import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DEFAULT_LANGUAGE_VOICE,
  sessionVoiceOptions,
  snapSpeed,
  spokenLanguagesOf,
  voicePatchOf,
  voiceSetupOf,
  withVoicePatch,
} from './language-voice.ts';

describe('voiceSetupOf', () => {
  it('reads a language over the defaults, whitelisting each field', () => {
    const setup = voiceSetupOf(
      { voices: { vi: { speak: false, speed: 1.3, volume: 4, voice: '' } } },
      'vi',
    );
    assert.equal(setup.speak, false);
    assert.equal(setup.speed, 1.25);
    assert.equal(setup.volume, 1);
    assert.equal(setup.voice, undefined);
    assert.deepEqual(voiceSetupOf({ voices: {} }, 'en'), DEFAULT_LANGUAGE_VOICE);
  });
});

describe('voicePatchOf', () => {
  it('names only what changed, and clears a removed voice with null', () => {
    const shown = { ...DEFAULT_LANGUAGE_VOICE, voice: 'v1' };
    assert.equal(voicePatchOf(shown, shown), null);
    assert.deepEqual(
      voicePatchOf(shown, withVoicePatch(shown, { gender: 'male', voice: undefined })),
      {
        gender: 'male',
        voice: null,
      },
    );
    assert.deepEqual(voicePatchOf(shown, { ...shown, volume: 0.4 }), { volume: 0.4 });
  });
});

describe('session voice fields', () => {
  it('speaks both sides of a two-way pair, the target first', () => {
    assert.deepEqual(spokenLanguagesOf({ source: 'vi', target: 'en' }, 'two-way'), ['en', 'vi']);
    assert.deepEqual(spokenLanguagesOf({ source: 'vi', target: 'en' }, 'one-way'), ['en']);
  });

  it('sends a setup per language and the flat fields of the first', () => {
    const setups = {
      en: { ...DEFAULT_LANGUAGE_VOICE, speed: 1.5, voice: 'en-v' },
      vi: { ...DEFAULT_LANGUAGE_VOICE, speak: false },
    } as const;
    const options = sessionVoiceOptions(
      (language) => setups[language as 'en' | 'vi'],
      ['en', 'vi'],
    );
    assert.equal(options.speed, 1.5);
    assert.equal(options.voice, 'en-v');
    assert.equal(options.voiceOutput, true);
    assert.deepEqual(options.voiceByLanguage?.vi, { speak: false, speed: 1, gender: 'female' });
  });

  it('snaps a rate onto an offered preset', () => {
    assert.equal(snapSpeed(0.6), 0.5);
    assert.equal(snapSpeed(9), 2);
  });
});
