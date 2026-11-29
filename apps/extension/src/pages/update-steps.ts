/**
 * The update page's three steps — download, copy into the folder, restart — and
 * the state each is in, read off where the install is.
 *
 * Choosing the folder is not a step of its own: it is the click that starts the
 * rest, and a folder refused at that point (wrong folder, no permission, another
 * copy) is reported before anything is downloaded, so every step still reads as
 * waiting. Only a failure inside a stage marks that stage.
 */

export type UpdateStepName = 'download' | 'copy' | 'restart';
export type UpdateStepState = 'waiting' | 'active' | 'done' | 'failed';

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
        return { download: 'failed', copy: 'waiting', restart: 'waiting' };
      if (progress.failedAt === 'copy')
        return { download: 'done', copy: 'failed', restart: 'waiting' };
      return { download: 'waiting', copy: 'waiting', restart: 'waiting' };
    default:
      return { download: 'waiting', copy: 'waiting', restart: 'waiting' };
  }
}
