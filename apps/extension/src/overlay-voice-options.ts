import type { TtsVoiceCatalog, VoiceGender } from '@chatofy/types';
import type { CaptureVoice, CaptureVoicePatch } from './messages';

/**
 * The overlay's voice menu as data: which choices it lists, which one the
 * stored voice is, and what choosing one writes.
 *
 * Kept apart from the content script so the rules web's picker follows are
 * tested without a DOM: each gender's default is always offered, so a catalog
 * that failed or is still loading leaves two real choices rather than none; and
 * a stored token the catalog no longer lists shows its gender's default, which
 * is what the server speaks for it.
 *
 * A menu value has to be a string, and a token is any string the API sends, so
 * the two kinds are prefixed and can never collide.
 */

const DEFAULT_PREFIX = 'default:';
const VOICE_PREFIX = 'voice:';
const GENDERS: readonly VoiceGender[] = ['female', 'male'];

export interface VoiceMenuOption {
  value: string;
  label: string;
}

/** The two defaults first, female then male, then the catalog's voices in its order. */
export function voiceMenuOptions(
  catalog: TtsVoiceCatalog | null,
  defaultLabel: (gender: VoiceGender) => string,
): VoiceMenuOption[] {
  return [
    ...GENDERS.map((gender) => ({
      value: `${DEFAULT_PREFIX}${gender}`,
      label: defaultLabel(gender),
    })),
    ...(catalog?.voices ?? []).map((voice) => ({
      value: `${VOICE_PREFIX}${voice.token}`,
      label: voice.label,
    })),
  ];
}

/** The option the stored voice is: its token when listed, its gender's default otherwise. */
export function voiceMenuValue(
  catalog: TtsVoiceCatalog | null,
  voice: Pick<CaptureVoice, 'gender' | 'voice'>,
): string {
  const listed =
    voice.voice !== undefined && catalog?.voices.some((entry) => entry.token === voice.voice);
  return listed ? `${VOICE_PREFIX}${voice.voice}` : `${DEFAULT_PREFIX}${voice.gender}`;
}

/**
 * What choosing `value` writes, as Settings writes it: a default clears the
 * token and sets the gender, a named voice sets both from the catalog. Null for
 * a value no option of this catalog carries.
 */
export function voicePatchOf(
  value: string,
  catalog: TtsVoiceCatalog | null,
): CaptureVoicePatch | null {
  if (value.startsWith(DEFAULT_PREFIX)) {
    const gender = GENDERS.find((entry) => `${DEFAULT_PREFIX}${entry}` === value);
    return gender ? { voice: null, gender } : null;
  }
  const token = value.slice(VOICE_PREFIX.length);
  const listed = value.startsWith(VOICE_PREFIX)
    ? catalog?.voices.find((entry) => entry.token === token)
    : undefined;
  return listed ? { voice: listed.token, gender: listed.gender } : null;
}
