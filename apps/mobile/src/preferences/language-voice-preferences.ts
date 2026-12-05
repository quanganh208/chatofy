/**
 * How each language is spoken, as the account's preferences document keeps it under
 * `voices[language]` — the per-language setup web's Settings › Translation › Voice
 * edits: whether that language is read aloud, in which gender, in which voice.
 *
 * Every patch names one language and only the fields that change, so a choice for
 * English never rewrites Vietnamese, and a voice chosen on another device survives.
 */

import {
  DEFAULT_VOICE_GENDER,
  type LanguageCode,
  type UserPreferences,
  type UserPreferencesPatch,
  type VoiceGender,
} from '@chatofy/types';

export interface LanguageVoice {
  speak: boolean;
  gender: VoiceGender;
  /** An opaque voice token; undefined is the gender's default voice. */
  voice: string | undefined;
}

export function languageVoiceFrom(
  preferences: UserPreferences,
  language: LanguageCode,
): LanguageVoice {
  const stored = preferences.voices[language];
  return {
    speak: stored?.speak ?? true,
    gender: stored?.gender ?? DEFAULT_VOICE_GENDER,
    voice: stored?.voice,
  };
}

export function speakPatch(language: LanguageCode, speak: boolean): UserPreferencesPatch {
  return { voices: { [language]: { speak } } };
}

/**
 * A gender pick. A chosen voice has a gender and only that gender's voices are
 * listed, so a real change goes back to the new gender's default voice, as web does.
 * `null`, not undefined: JSON drops undefined, and the old token would come back.
 */
export function genderPatch(language: LanguageCode, gender: VoiceGender): UserPreferencesPatch {
  return { voices: { [language]: { gender, voice: null } } };
}

export function voicePatch(
  language: LanguageCode,
  voice: string | undefined,
): UserPreferencesPatch {
  return { voices: { [language]: { voice: voice ?? null } } };
}
