/**
 * The meeting voice: the one voice other participants hear this speaker's
 * translation in, kept in the account's per-language voice setup that the
 * translate tab and web's `/translate` also use — web's `ConferenceVoiceChip` and
 * the speaker leg's `sessionVoiceOptions` call.
 *
 * One meeting voice while `/translate` keeps one per language: a change here is
 * written into EVERY language's setup, and the first language's setup is the one
 * shown — what one control for "the voice" says.
 *
 * Pure (no React Native imports), so it runs under `node --test`.
 */
import {
  LANGUAGE_CODES,
  type LanguageCode,
  type LanguageVoicePatch,
  type UserPreferences,
  type UserPreferencesPatch,
} from '@chatofy/types';
import type { ConferenceLegVoice } from '@chatofy/realtime-client';
import {
  sessionVoiceOptions,
  voicePatchOf,
  voiceSetupOf,
  withVoicePatch,
  type LanguageVoiceSetup,
} from '../translate/language-voice.ts';

/** The setup the meeting voice control shows: the first language's. */
export function shownMeetingVoice(
  preferences: Pick<UserPreferences, 'voices'>,
): LanguageVoiceSetup {
  return voiceSetupOf(preferences, LANGUAGE_CODES[0]);
}

/**
 * The account patch that applies `patch` to every language's setup, or null when it
 * changes nothing. A gender change passes `voice: undefined`, which clears every
 * per-language voice picked on `/translate` so the new gender's default plays.
 */
export function everyLanguageVoicePatch(
  preferences: Pick<UserPreferences, 'voices'>,
  patch: Partial<LanguageVoiceSetup>,
): UserPreferencesPatch | null {
  const voices: Partial<Record<LanguageCode, LanguageVoicePatch>> = {};
  for (const language of LANGUAGE_CODES) {
    const shown = voiceSetupOf(preferences, language);
    const changed = voicePatchOf(shown, withVoicePatch(shown, patch));
    if (changed) voices[language] = changed;
  }
  return Object.keys(voices).length > 0 ? { voices } : null;
}

/** The languages a speaker of `source` may be translated into: every other one. */
export function meetingVoiceLanguages(source: LanguageCode): LanguageCode[] {
  return LANGUAGE_CODES.filter((language) => language !== source);
}

/**
 * The speaker leg's voice, read from the account at join: every language's setup,
 * since the room's languages change while the leg runs. The leg drops each `speak`,
 * since who is listening decides that.
 */
export function meetingLegVoice(
  preferences: Pick<UserPreferences, 'voices'>,
  source: LanguageCode,
): ConferenceLegVoice {
  const { voiceGender, speed, voiceByLanguage } = sessionVoiceOptions(
    (language) => voiceSetupOf(preferences, language),
    meetingVoiceLanguages(source),
  );
  return { voiceGender, speed, voiceByLanguage };
}
