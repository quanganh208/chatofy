/**
 * The update page's three steps — download, copy into the folder, restart — and
 * the state each is in, read off where the install is.
 *
 * Choosing the folder is not a step of its own: it is the click that starts the
 * rest, and a folder refused at that point (wrong folder, no permission, another
 * copy) is reported before anything is downloaded, so every step still reads as
 * not started. Only a failure inside a stage marks that stage.
 *
 * "Waiting" is for a step queued behind one that is running. Before the run, and
 * after it stopped, a step it never reached is "not started": three "waiting"
 * steps on a page where nothing runs read as work in progress.
 */

export type UpdateStepName = 'download' | 'copy' | 'restart';
export type UpdateStepState = 'notStarted' | 'waiting' | 'active' | 'done' | 'failed';

export const UPDATE_STEPS: readonly UpdateStepName[] = ['download', 'copy', 'restart'];

/** Where the install is: the page state's kind, and for a failure the stage it stopped in. */
export type UpdateProgress =
  | { kind: 'idle' | 'choosing' | 'downloading' | 'installing' | 'done' }
  | { kind: 'error'; failedAt: 'download' | 'copy' | null };

export function updateStepStates(
  progress: UpdateProgress,
): Record<UpdateStepName, UpdateStepState> {
  switch (progress.kind) {
    case 'downloading':
      return { download: 'active', copy: 'waiting', restart: 'waiting' };
    case 'installing':
      return { download: 'done', copy: 'active', restart: 'waiting' };
    case 'done':
      return { download: 'done', copy: 'done', restart: 'active' };
    case 'error':
      if (progress.failedAt === 'download')
        return { download: 'failed', copy: 'notStarted', restart: 'notStarted' };
      if (progress.failedAt === 'copy')
        return { download: 'done', copy: 'failed', restart: 'notStarted' };
      return { download: 'notStarted', copy: 'notStarted', restart: 'notStarted' };
    default:
      return { download: 'notStarted', copy: 'notStarted', restart: 'notStarted' };
  }
}
