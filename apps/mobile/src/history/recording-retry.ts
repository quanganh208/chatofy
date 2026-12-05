/**
 * What pressing play does after the recording failed, for one visit to a
 * conversation's page. Pure, so it is tested with `node --test`.
 *
 * - The fetch failed (offline, a server error): fetch again, as often as asked.
 * - The player could not open the file: it may be a bad copy, so delete it and fetch
 *   afresh — once per visit. A second failure is the file's format (a WebM on a phone
 *   that cannot decode it), which another download of the same bytes cannot change.
 */

export type RecordingRetry = 'refetch' | 'refetch-fresh' | 'none';

export function recordingRetry(state: {
  fetchFailed: boolean;
  playerFailed: boolean;
  /** A fresh fetch after a player failure was already spent this visit. */
  freshRetryUsed: boolean;
}): RecordingRetry {
  if (state.fetchFailed) return 'refetch';
  if (state.playerFailed) return state.freshRetryUsed ? 'none' : 'refetch-fresh';
  return 'none';
}
