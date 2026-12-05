/**
 * How each language is spoken — whether at all, which gender's default, how fast,
 * which voice, and how loud — as web's voice panel sets it, per language.
 *
 * Per language rather than once, because the two sides of a conversation are heard by
 * different people and spoken by different engines. The values live in the account's
 * `voices` document (shared with web and the extension), read here through the same
 * whitelist web applies, and written back as a patch of only the fields that changed —
 * so a field this phone did not touch never overwrites a choice made on another device.
 */

import {
  AUTO_DETECT,
  DEFAULT_LANGUAGE_PAIR,
  DEFAULT_VOICE_GENDER,
  PREFERENCES_LIMITS,
  type LanguageCode,
  type LanguageVoicePatch,
  type SessionLanguagePair,
  type SessionOptions,
  type UserPreferences,
  type VoiceGender,
} from '@chatofy/types';
import { asksTwoWay, type ConversationMode } from './translate-mode.ts';

export interface LanguageVoiceSetup {
  /** Whether translations into this language are spoken at all. */
  speak: boolean;
  /** Which gender's default speaks when no voice is named. */
  gender: VoiceGender;
  /** Speaking rate; whether it applies is the engine's (`speedAdjustable`). */
  speed: number;
  /** An opaque token from this language's catalog; absent is the gender default. */
  voice?: string;
  /** Playback gain, 0..1: synced in `voices` like web's, applied on this phone's speaker. */
  volume: number;
}

export const DEFAULT_LANGUAGE_VOICE: LanguageVoiceSetup = Object.freeze({
  speak: true,
  gender: DEFAULT_VOICE_GENDER,
  speed: 1,
  volume: 1,
});

/** The rates offered, the full range the wire accepts. */
export const SPEED_PRESETS = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Onto the nearest offered rate, so the segmented control always has a segment selected. */
export function snapSpeed(value: number): number {
  const bounded = clamp(value, PREFERENCES_LIMITS.MIN_SPEED, PREFERENCES_LIMITS.MAX_SPEED);
  let nearest: number = SPEED_PRESETS[0];
  for (const preset of SPEED_PRESETS) {
    if (Math.abs(preset - bounded) < Math.abs(nearest - bounded)) nearest = preset;
  }
  return nearest;
}

const validToken = (token: unknown): token is string =>
  typeof token === 'string' &&
  token.length > 0 &&
  token.length <= PREFERENCES_LIMITS.MAX_VOICE_TOKEN_CHARS;

/** One language's setup as the screen shows it: the document's fields over the defaults. */
export function voiceSetupOf(
  preferences: Pick<UserPreferences, 'voices'>,
  language: LanguageCode,
): LanguageVoiceSetup {
  const stored = preferences.voices[language] ?? {};
  const setup: LanguageVoiceSetup = {
    speak: typeof stored.speak === 'boolean' ? stored.speak : DEFAULT_LANGUAGE_VOICE.speak,
    gender: stored.gender ?? DEFAULT_LANGUAGE_VOICE.gender,
    speed:
      typeof stored.speed === 'number' && Number.isFinite(stored.speed)
        ? snapSpeed(stored.speed)
        : DEFAULT_LANGUAGE_VOICE.speed,
    volume:
      typeof stored.volume === 'number' && Number.isFinite(stored.volume)
        ? clamp(stored.volume, 0, 1)
        : DEFAULT_LANGUAGE_VOICE.volume,
  };
  return validToken(stored.voice) ? { ...setup, voice: stored.voice } : setup;
}

/**
 * The fields of `next` that differ from `shown`, as the contract accepts them, or null.
 * A voice removed (a gender change means "that gender's default") is sent as
 * `voice: null`, which removes the stored one; left out, the old voice would stay named.
 */
export function voicePatchOf(
  shown: LanguageVoiceSetup,
  next: LanguageVoiceSetup,
): LanguageVoicePatch | null {
  const out: LanguageVoicePatch = {};
  if (next.speak !== shown.speak) out.speak = next.speak;
  if (next.gender !== shown.gender) out.gender = next.gender;
  const speed = snapSpeed(next.speed);
  if (speed !== shown.speed) out.speed = speed;
  const volume = clamp(next.volume, 0, 1);
  if (volume !== shown.volume) out.volume = volume;
  const voice = validToken(next.voice) ? next.voice : null;
  if (voice !== (shown.voice ?? null)) out.voice = voice;
  return Object.keys(out).length > 0 ? out : null;
}

/** A setup with `patch` applied; `voice: undefined` in the patch means the gender default. */
export function withVoicePatch(
  setup: LanguageVoiceSetup,
  patch: Partial<LanguageVoiceSetup>,
): LanguageVoiceSetup {
  const next = { ...setup, ...patch };
  if (next.voice === undefined) delete next.voice;
  return next;
}

/**
 * The languages a conversation from `pair` in `mode` may speak, the one a declared turn
 * speaks first: both sides of a two-way pair, the target of anything else.
 */
export function spokenLanguagesOf(
  pair: SessionLanguagePair,
  mode: ConversationMode,
): LanguageCode[] {
  return pair.source !== AUTO_DETECT && asksTwoWay(pair, mode)
    ? [pair.target, pair.source]
    : [pair.target];
}

/**
 * The voice fields of a start that may speak `languages`, the first leading: the
 * per-language setup this build means, and the flat fields an older API reads off the
 * first language.
 */
export function sessionVoiceOptions(
  setupFor: (language: LanguageCode) => LanguageVoiceSetup,
  languages: readonly LanguageCode[],
): Pick<SessionOptions, 'voiceGender' | 'voiceOutput' | 'speed' | 'voice' | 'voiceByLanguage'> {
  const primary = setupFor(languages[0] ?? DEFAULT_LANGUAGE_PAIR.target);
  return {
    voiceGender: primary.gender,
    voiceOutput: primary.speak,
    speed: primary.speed,
    ...(primary.voice ? { voice: primary.voice } : {}),
    voiceByLanguage: Object.fromEntries(
      languages.map((language) => {
        const { speak, speed, gender, voice } = setupFor(language);
        return [language, { speak, speed, gender, ...(voice ? { voice } : {}) }];
      }),
    ),
  };
}
