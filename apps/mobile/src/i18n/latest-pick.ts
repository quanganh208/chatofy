/**
 * Numbers each language pick so only the newest one's answer is acted on. Two quick
 * picks race to the account: an older pick's refusal must not flip the screen back
 * while a newer one is in flight, and an older success landing late must not
 * overwrite the newer choice.
 */

export interface PickSequence {
  /** Starts a pick and returns its number. */
  start: () => number;
  /** Whether `pick` is still the newest one started. */
  isLatest: (pick: number) => boolean;
}

export function createPickSequence(): PickSequence {
  let latest = 0;
  return {
    start: () => ++latest,
    isLatest: (pick) => pick === latest,
  };
}
