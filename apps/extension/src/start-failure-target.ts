/**
 * Where a failed start or toggle is reported, so that reporting it never takes
 * the recording indicator down on a tab that is still being recorded.
 *
 * `startCapture` mints the stream id before it touches any state, so a start
 * that fails for want of an `activeTab` grant leaves a running capture exactly as
 * it was. The report must then not say otherwise:
 *
 * - nothing is running: the failure replaces the captured state, as before;
 * - a capture is running and the failure came from another tab: that tab's own
 *   overlay is told, and the recorded tab is left alone;
 * - a capture is running and the failure is about it (or the asking tab is not
 *   known): the line is added to its overlay with the indicator kept.
 */
export type StartFailureTarget =
  { kind: 'replace' } | { kind: 'askingTab'; tabId: number } | { kind: 'keepCapture' };

export function startFailureTarget(
  capturing: boolean,
  capturedTabId: number | null,
  askingTabId: number | undefined,
): StartFailureTarget {
  if (!capturing) return { kind: 'replace' };
  if (askingTabId !== undefined && askingTabId !== capturedTabId) {
    return { kind: 'askingTab', tabId: askingTabId };
  }
  return { kind: 'keepCapture' };
}
