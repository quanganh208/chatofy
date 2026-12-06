/**
 * The decisions the pre-join screen makes, as web's `pre-join-stage.tsx` and
 * `use-pre-join-media.ts` make them: which language a meeting is joined in, whether
 * that choice is saved back to the account, when Join now is pressable, which
 * devices a picker lists, and how loud the meter reads.
 *
 * Pure (no React Native imports), so it runs under `node --test`.
 */
import type { LanguageCode } from '@chatofy/types/domain';

/** What the person settled on before pressing Join now. */
export interface PreJoinChoice {
  displayName: string;
  sourceLanguage: LanguageCode;
  micOn: boolean;
  camOn: boolean;
  /** The picked camera; undefined is the platform default. */
  cameraId?: string;
}

/** The language a meeting is joined in when nothing is stored and nothing picked. */
export const DEFAULT_MEETING_LANGUAGE: LanguageCode = 'vi';

/**
 * What the person picked, else the language they last joined with (an account
 * preference, so the phone joins in what the laptop did), else Vietnamese. The
 * stored one counts only once the account's preferences are its own, not defaults.
 */
export function meetingLanguage(
  picked: LanguageCode | null,
  stored: LanguageCode | null,
  hydrated: boolean,
): LanguageCode {
  return picked ?? (hydrated ? stored : null) ?? DEFAULT_MEETING_LANGUAGE;
}

/** The language to write back on join, or null when the account already has it. */
export function meetingLanguageToSave(
  chosen: LanguageCode,
  stored: LanguageCode | null,
): LanguageCode | null {
  return chosen === stored ? null : chosen;
}

/** Join now needs a name, and is pressed once. */
export function canJoinMeeting(name: string, joining: boolean): boolean {
  return name.trim().length > 0 && !joining;
}

/** One device as `enumerateDevices` reports it. */
export interface MediaDeviceEntry {
  deviceId: string;
  kind: string;
  label: string;
}

/** The id the platform uses for "whatever the system picks"; the picker offers it as its own row. */
const SYSTEM_DEFAULT_ID = 'default';

/** The devices of `kind` a picker lists under its "System default" row. */
export function pickerDevices(
  devices: readonly MediaDeviceEntry[],
  kind: 'audioinput' | 'videoinput',
): MediaDeviceEntry[] {
  return devices.filter(
    (device) => device.kind === kind && device.deviceId && device.deviceId !== SYSTEM_DEFAULT_ID,
  );
}

/**
 * Loudness 0–1 for the meter: the RMS of one buffer, scaled ×4 so speech at a
 * normal distance fills most of the bar, as web's meter reads its analyser.
 */
export function micMeterLevel(samples: ArrayLike<number>): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    const sample = samples[i] ?? 0;
    sum += sample * sample;
  }
  return Math.min(1, Math.sqrt(sum / samples.length) * 4);
}
