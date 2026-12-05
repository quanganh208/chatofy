/**
 * How long a conversation has been open, counting only the time it was not paused:
 * web's elapsed clock (`elapsed-clock.tsx`), the same number History shows afterwards
 * (`endedAt - startedAt - pausedMs`).
 */

import { pausedMsBefore, type PauseInterval } from '@chatofy/realtime-client';

/**
 * Whole seconds of active time at `now`. While a pause is open the reading is pinned to
 * the instant it began, so the clock holds still; just after a resume it reads no
 * earlier than the resume, so it picks up where it stopped. A malformed or future start
 * reads 0 rather than a negative or NaN number.
 */
export function elapsedSeconds(
  startedAt: string | null,
  pauses: readonly PauseInterval[],
  now: number,
): number {
  if (!startedAt) return 0;
  const began = Date.parse(startedAt);
  if (Number.isNaN(began)) return 0;
  const last = pauses.at(-1);
  const paused = last !== undefined && last.endedAt === null;
  const readAt = paused ? last.startedAt : Math.max(now, last?.endedAt ?? now);
  return Math.max(0, Math.floor((readAt - began - pausedMsBefore(pauses, readAt)) / 1000));
}

/** Whether a pause is open, so the clock need not tick. */
export function isPausedNow(pauses: readonly PauseInterval[]): boolean {
  const last = pauses.at(-1);
  return last !== undefined && last.endedAt === null;
}

/** `m:ss`, widening to `h:mm:ss` once there is an hour: a stopwatch, not a timestamp. */
export function formatElapsed(totalSeconds: number): string {
  const whole = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const ss = String(whole % 60).padStart(2, '0');
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${ss}` : `${minutes}:${ss}`;
}

/** Where the recording began relative to the conversation, or null before it opened. */
export function recordingOffsetMs(
  recordingStartedAtMs: number | null,
  startedAt: string | null,
  maxMs: number,
): number | null {
  if (recordingStartedAtMs === null || !startedAt) return null;
  const began = Date.parse(startedAt);
  if (Number.isNaN(began)) return null;
  return Math.min(Math.max(0, recordingStartedAtMs - began), maxMs);
}

/** A position in the recording for a turn at `offsetMs` of the conversation, or null. */
export function mediaOffset(offsetMs: number | null, audioOffsetMs: number | null): number | null {
  if (offsetMs === null) return null;
  return Math.max(0, offsetMs - (audioOffsetMs ?? 0));
}
