import type { MessageKey } from '@chatofy/i18n';

/**
 * Where the update page starts, and how far a run has got.
 *
 * The page has two ways in. The first run has no folder yet, so it opens on a
 * guide: which folder, why, and what Chrome's prompt will ask. Every run after it
 * has the folder saved, so it is one button. And when the popup's notice opened
 * the page (`#start`) with a folder Chrome still lets this page write, the click
 * in the popup already said "update", so the page starts on its own; asking again
 * would be a second click for the same decision. Chrome's permission is re-asked
 * only when Chrome no longer holds it, and that needs a click on this page,
 * because `requestPermission` refuses to prompt without one.
 *
 * A run is three steps — check the folder, download, copy — then the restart,
 * which ends this page. The progress shows the step in words, not a percentage it
 * cannot measure: the bar only marks how far along the three steps it is.
 */

/** The hash the popup's notice opens the page at, to update on arrival. */
export const START_HASH = '#start';

export type UpdateEntry = 'unsupported' | 'first-run' | 'saved' | 'auto-start';

export function updateEntry({
  canEdit,
  hasSavedFolder,
  access,
  startRequested,
}: {
  /** The browser lets a page edit a folder, and this build carries its id key. */
  canEdit: boolean;
  hasSavedFolder: boolean;
  /** Chrome's write permission for the saved folder, as `queryPermission` reports it. */
  access: PermissionState | null;
  /** The page was opened at `START_HASH`. */
  startRequested: boolean;
}): UpdateEntry {
  if (!canEdit) return 'unsupported';
  if (!hasSavedFolder) return 'first-run';
  return startRequested && access === 'granted' ? 'auto-start' : 'saved';
}

export type UpdateRunKind = 'choosing' | 'checking' | 'downloading' | 'installing' | 'done';

export const UPDATE_STEP_COUNT = 3;

export interface UpdateProgressView {
  /** 1-based; the step under way, or the last one once done. */
  step: number;
  /** The bar's fill, 0–100. */
  percent: number;
  /** What the step is doing, in words. */
  label: MessageKey;
}

/**
 * The progress for a run in `kind`. Choosing is step 1 at nothing done: the
 * picker is open and nothing is checked yet. Done fills the bar: every file is in
 * place and the restart is a frame away.
 */
export function updateProgress(kind: UpdateRunKind): UpdateProgressView {
  switch (kind) {
    case 'choosing':
      return { step: 1, percent: 0, label: 'extension.update.choosing' };
    case 'checking':
      return { step: 1, percent: 10, label: 'extension.update.checking' };
    case 'downloading':
      return { step: 2, percent: 40, label: 'extension.update.downloading' };
    case 'installing':
      return { step: 3, percent: 75, label: 'extension.update.installing' };
    case 'done':
      return { step: 3, percent: 100, label: 'extension.update.restarting' };
  }
}
