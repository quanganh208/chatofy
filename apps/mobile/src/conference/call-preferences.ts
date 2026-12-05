/**
 * What a person chose for reading and hearing a call — captions on or off, their
 * size, and how loud the other people's own voices are — kept in the account's
 * `call` document, so captions set up on the laptop are the captions on the phone.
 * Web's `use-call-preferences.ts`; the document is already read field by field by
 * `parseUserPreferences`, so this only clamps what it writes.
 *
 * Also the bookkeeping that applies the original-voices volume to remote audio
 * tracks without a native call for every peer update.
 *
 * Pure (no React Native imports), so it runs under `node --test`.
 */
import type {
  CallPreferencesDocument,
  CaptionSizePreference,
  UserPreferencesPatch,
} from '@chatofy/types';

export type CallPreferences = CallPreferencesDocument;
export type CaptionSize = CaptionSizePreference;

/** The sizes offered, smallest first, with the letters web's menu shows. */
export const CAPTION_SIZE_OPTIONS: ReadonlyArray<{ value: CaptionSize; label: string }> = [
  { value: 'sm', label: 'S' },
  { value: 'md', label: 'M' },
  { value: 'lg', label: 'L' },
  { value: 'xl', label: 'XL' },
];

const clampVolume = (value: number) => Math.min(1, Math.max(0, value));

/** The account patch for a change to the call preferences, the volume kept within 0–1. */
export function callPreferencesPatch(patch: Partial<CallPreferences>): UserPreferencesPatch {
  return {
    call:
      patch.originalVolume === undefined
        ? patch
        : { ...patch, originalVolume: clampVolume(patch.originalVolume) },
  };
}

/** "80%": the volume as the readout beside the slider writes it. */
export function volumePercent(volume: number): string {
  return `${Math.round(clampVolume(volume) * 100)}%`;
}

/** A remote audio track whose playback gain can be set (react-native-webrtc's `_setVolume`). */
export interface VolumeTrack {
  id: string;
  setVolume: (volume: number) => void;
}

/**
 * Sets `volume` on every track not already at it, and forgets tracks that are gone.
 * `applied` is the caller's record across calls (track id → volume set), so a peer
 * update that changes only a caption costs no native call.
 */
export function applyTrackVolume(
  tracks: readonly VolumeTrack[],
  applied: Map<string, number>,
  volume: number,
): void {
  const target = clampVolume(volume);
  const live = new Set<string>();
  for (const track of tracks) {
    live.add(track.id);
    if (applied.get(track.id) === target) continue;
    try {
      track.setVolume(target);
      applied.set(track.id, target);
    } catch {
      // A track that ended between the read and the call has nothing to set.
      applied.delete(track.id);
    }
  }
  for (const id of applied.keys()) if (!live.has(id)) applied.delete(id);
}
