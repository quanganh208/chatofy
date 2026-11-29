import {
  DEFAULT_VOICE_GENDER,
  languageVoicePatchSchema,
  mergePreferences,
  representablePair,
  sessionLanguagePairSchema,
  type LanguageCode,
  type LanguageVoicePatch,
  type LanguageVoicePreference,
  type SessionLanguagePair,
  type UserPreferences,
  type UserPreferencesPatch,
} from '@chatofy/types';
import type { CaptureSettings, CaptureVoice, CaptureVoicePatch } from './messages';
import { outboundPairOf } from './outbound-language-pair';

/**
 * How the extension's own fields sit inside the account document.
 *
 * - `languagePair`  is `pairs.extension`: the extension opens with its own pair,
 *   because a meeting translates the OTHER side and no other surface does.
 * - `voice`         is `voices[target]`: the voice belongs to the language that is
 *   spoken, which in a meeting is the pair's target. Changing the target
 *   therefore changes which stored voice the popup shows, as it does on web.
 * - `outboundVoice` is `voices[outbound target]`: the language the other people
 *   hear the user in, which is a different language with its own stored voice.
 * - `contextId`     is `contextId`, with `null` read as "no context".
 */
export interface SyncedCaptureFields {
  languagePair: SessionLanguagePair;
  voice: CaptureVoice;
  outboundVoice: CaptureSettings['outboundVoice'];
  contextId: string | undefined;
}

/**
 * What a language with nothing stored sounds like: spoken, the default gender,
 * normal speed, full volume — the same defaults web reads an absent entry as.
 */
export const DEFAULT_CAPTURE_VOICE: CaptureVoice = {
  speak: true,
  gender: DEFAULT_VOICE_GENDER,
  speed: 1,
  volume: 1,
};

/** One language's stored voice with every absent field filled from the defaults. */
export function resolvedVoiceOf(stored: LanguageVoicePreference | undefined): CaptureVoice {
  const voice: CaptureVoice = {
    speak: stored?.speak ?? DEFAULT_CAPTURE_VOICE.speak,
    gender: stored?.gender ?? DEFAULT_CAPTURE_VOICE.gender,
    speed: stored?.speed ?? DEFAULT_CAPTURE_VOICE.speed,
    volume: stored?.volume ?? DEFAULT_CAPTURE_VOICE.volume,
  };
  if (stored?.voice !== undefined) voice.voice = stored.voice;
  return voice;
}

/**
 * `voice` without `speak` and `volume`, which the outbound leg has no use for:
 * it always speaks, and its stored volume is the reader's listening level, not
 * how loud the meeting hears them.
 */
export function outboundVoiceOf(voice: CaptureVoice): CaptureSettings['outboundVoice'] {
  const { speak: _speak, volume: _volume, ...rest } = voice;
  return rest;
}

/**
 * `current` with `patch` applied, for a surface showing the change before the
 * account answers. `voice: null` drops the token; fields `current` does not
 * carry (an outbound voice has no `speak` and no `volume`) stay absent.
 */
export function withVoicePatch<
  V extends Omit<CaptureVoice, 'speak' | 'volume'> & { speak?: boolean; volume?: number },
>(current: V, patch: CaptureVoicePatch): V {
  const next: V = { ...current };
  if (patch.speak !== undefined && 'speak' in current) next.speak = patch.speak;
  if (patch.gender !== undefined) next.gender = patch.gender;
  if (patch.speed !== undefined) next.speed = patch.speed;
  if (patch.volume !== undefined && 'volume' in current) next.volume = patch.volume;
  if (patch.voice === null) delete next.voice;
  else if (patch.voice !== undefined) next.voice = patch.voice;
  return next;
}

/** The voices of both legs for this pair, resolved from one document. */
export function captureVoicesOf(
  preferences: UserPreferences | null,
  pair: SessionLanguagePair,
): Pick<SyncedCaptureFields, 'voice' | 'outboundVoice'> {
  const voices = preferences?.voices ?? {};
  return {
    voice: resolvedVoiceOf(voices[pair.target]),
    outboundVoice: outboundVoiceOf(resolvedVoiceOf(voices[outboundPairOf(pair).target])),
  };
}

export function syncedFieldsOf(preferences: UserPreferences): SyncedCaptureFields {
  // Through `representablePair` on read as well as on write: a detect pair
  // stored by another client for a target this build cannot detect into would
  // otherwise reach a picker that cannot show it.
  const languagePair = representablePair(preferences.pairs.extension);
  return {
    languagePair,
    ...captureVoicesOf(preferences, languagePair),
    contextId: preferences.contextId ?? undefined,
  };
}

/**
 * A change to what the extension syncs. `voice` edits one language's voice:
 * `voiceLanguage` when given (the outbound target, say), otherwise the target of
 * the pair being set, or of the stored pair.
 */
export interface SyncedChange {
  languagePair?: SessionLanguagePair;
  voice?: CaptureVoicePatch;
  voiceLanguage?: LanguageCode;
  contextId?: string | null;
}

/**
 * A voice patch from a message, every field checked on its own.
 *
 * Field by field rather than all or nothing, because the sender may be a content
 * script on a meeting page and `sendMessage` types its payload as `any`: one bad
 * field (a speed of 9) is dropped and the rest of the change still applies. The
 * bounds are the account schema's, so nothing kept here can make the API refuse
 * the PATCH. Null when no field survives.
 */
export function parseVoicePatch(raw: unknown): CaptureVoicePatch | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const candidate = raw as Record<string, unknown>;
  const shape = languageVoicePatchSchema.shape;
  const patch: CaptureVoicePatch = {};
  const speak = shape.speak.safeParse(candidate.speak);
  if (speak.success && speak.data !== undefined) patch.speak = speak.data;
  const gender = shape.gender.safeParse(candidate.gender);
  if (gender.success && gender.data !== undefined) patch.gender = gender.data;
  const speed = shape.speed.safeParse(candidate.speed);
  if (speed.success && speed.data !== undefined) patch.speed = speed.data;
  const volume = shape.volume.safeParse(candidate.volume);
  if (volume.success && volume.data !== undefined) patch.volume = volume.data;
  const voice = shape.voice.safeParse(candidate.voice);
  if (voice.success && voice.data !== undefined) patch.voice = voice.data;
  return Object.keys(patch).length === 0 ? null : patch;
}

const samePair = (a: SessionLanguagePair, b: SessionLanguagePair) =>
  a.source === b.source && a.target === b.target;

/**
 * Only the fields of `patch` that differ from `current`, or null when none do.
 * `voice: null` counts as a change only while a token is stored.
 */
function changedVoiceFields(
  current: CaptureVoice,
  patch: CaptureVoicePatch,
): LanguageVoicePatch | null {
  const changed: LanguageVoicePatch = {};
  if (patch.speak !== undefined && patch.speak !== current.speak) changed.speak = patch.speak;
  if (patch.gender !== undefined && patch.gender !== current.gender) changed.gender = patch.gender;
  if (patch.speed !== undefined && patch.speed !== current.speed) changed.speed = patch.speed;
  if (patch.volume !== undefined && patch.volume !== current.volume) changed.volume = patch.volume;
  if (patch.voice === null) {
    if (current.voice !== undefined) changed.voice = null;
  } else if (patch.voice !== undefined && patch.voice !== current.voice) {
    changed.voice = patch.voice;
  }
  return Object.keys(changed).length === 0 ? null : changed;
}

/**
 * The patch that turns the document into one carrying `change`, or null when it
 * already does.
 *
 * Built against the current document rather than from the change alone, because
 * a voice only means something next to a language. The comparison runs against
 * what is stored NOW, field by field, so a message that repeats an old value
 * beside a new pair changes the pair and leaves every voice alone, and a change
 * that equals what is stored is not sent at all. A voice change touches
 * `voices[that language]` and nothing else in the document.
 */
export function patchFromSynced(
  current: UserPreferences,
  change: SyncedChange,
): UserPreferencesPatch | null {
  const before = syncedFieldsOf(current);
  const patch: UserPreferencesPatch = {};

  const pair = change.languagePair
    ? representablePair(sessionLanguagePairSchema.parse(change.languagePair))
    : undefined;
  if (pair && !samePair(pair, before.languagePair)) {
    patch.pairs = { extension: pair };
  }
  if (change.voice !== undefined) {
    const language = change.voiceLanguage ?? (pair ?? before.languagePair).target;
    const voice = changedVoiceFields(resolvedVoiceOf(current.voices[language]), change.voice);
    if (voice !== null) patch.voices = { [language]: voice };
  }
  if ('contextId' in change && (change.contextId ?? undefined) !== before.contextId) {
    patch.contextId = change.contextId ?? null;
  }

  if (Object.keys(patch).length === 0) return null;
  // A patch that lands on the same document is not worth a request.
  return JSON.stringify(mergePreferences(current, patch)) === JSON.stringify(current)
    ? null
    : patch;
}
