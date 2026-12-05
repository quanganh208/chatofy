/**
 * Where a stored turn sits in its recording, and how that moment is written — the
 * same two rules web's transcript gutter, player and exports use, so a line marked
 * `0:06` on a phone is `0:06` in a downloaded file and on web.
 */

/**
 * A position inside a recording as `m:ss`, or `h:mm:ss` past an hour. Seconds are
 * floored, not rounded: the label is a moment to seek to, and landing just before a
 * line's first syllable is recoverable where landing after it is not. No dictionary
 * key, because every interface language writes it with latin digits and a colon.
 */
export function formatOffset(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const seconds = `${total % 60}`.padStart(2, '0');
  const minutes = Math.floor(total / 60) % 60;
  const hours = Math.floor(total / 3600);
  return hours > 0
    ? `${hours}:${`${minutes}`.padStart(2, '0')}:${seconds}`
    : `${minutes}:${seconds}`;
}

/**
 * A turn's conversation time moved onto the recording's clock: the recording starts
 * `audioOffsetMs` after the conversation does. Null in, null out — a turn with no
 * measured offset has no position to show, never `0:00`.
 */
export function mediaOffset(offsetMs: number | null, audioOffsetMs: number | null): number | null {
  if (offsetMs === null) return null;
  return Math.max(0, offsetMs - (audioOffsetMs ?? 0));
}
