/**
 * Whether the transcript is scrolled to its newest line, within a tolerance.
 *
 * The transcript follows the conversation only while the reader is at the
 * bottom. Scrolled up to reread something, a new turn must not yank them back
 * down; scrolled back to the bottom, following resumes. The tolerance absorbs
 * fractional scroll positions at non-integer zoom levels, where an exact
 * comparison would read "at the bottom" as a few tenths of a pixel short.
 */
export const BOTTOM_TOLERANCE_PX = 24;

export function isNearBottom(
  scrollTop: number,
  clientHeight: number,
  scrollHeight: number,
): boolean {
  return scrollHeight - (scrollTop + clientHeight) <= BOTTOM_TOLERANCE_PX;
}

/**
 * The same question with the newest line at the top: the reader is following
 * while the list is scrolled to its start. Same tolerance, for the same reason.
 */
export function isNearTop(scrollTop: number): boolean {
  return scrollTop <= BOTTOM_TOLERANCE_PX;
}
