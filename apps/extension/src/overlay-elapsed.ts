/**
 * How long the capture has been running, as the overlay's indicator writes it.
 *
 * `mm:ss` for the first hour and `h:mm:ss` after, the way a call timer reads.
 * Digits only, so the same string serves every locale. A start in the future —
 * the worker's and the page's clocks are the same machine's, but `Date.now()` is
 * not monotonic — reads as zero rather than as a negative time.
 */
export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const two = (n: number) => String(n).padStart(2, '0');
  return hours > 0 ? `${hours}:${two(minutes)}:${two(seconds)}` : `${two(minutes)}:${two(seconds)}`;
}
