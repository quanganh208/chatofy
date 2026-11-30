import type { MessageKey } from '@chatofy/i18n';
import type { UpdateFailureReason } from './update-package';

/**
 * What the update page says for each way an update stops: one sentence for what
 * happened, and the one next step that can get past it. Never a dead end — the
 * last resort, updating by hand, is always a step.
 *
 * - `retry` for a stop the same folder may get past: the network, a write that
 *   failed part way.
 * - `choose-folder` when the folder itself was the problem, or Chrome refused
 *   it: the picker asks Chrome afresh, which a refused permission on a remembered
 *   folder may not.
 * - `manual` when nothing this page can do will help: the browser cannot edit
 *   folders, or the download is not an update this page can install.
 * - `up-to-date` when there was nothing newer to install. Not a failure, and
 *   no step is pressed on the reader: Retry would ask the same server the same
 *   question. Updating by hand stays on the page, quietly, for the rare release
 *   the server has not caught up with.
 */

export type UpdateNextAction = 'retry' | 'choose-folder' | 'manual' | 'up-to-date';

export const UPDATE_FAILURE_VIEW: Record<
  UpdateFailureReason,
  { cause: MessageKey; action: UpdateNextAction }
> = {
  unsupported: { cause: 'extension.update.errorUnsupported', action: 'manual' },
  permission: { cause: 'extension.update.errorPermission', action: 'choose-folder' },
  'wrong-folder': { cause: 'extension.update.errorWrongFolder', action: 'choose-folder' },
  'other-copy': { cause: 'extension.update.errorOtherCopy', action: 'choose-folder' },
  // The download answered 404: a release without its package, or a broken deploy.
  // Not news that this copy is current, so it is said as a stop, not as up to date.
  'no-release': { cause: 'extension.update.errorNoPackage', action: 'manual' },
  'not-newer': { cause: 'extension.update.upToDate', action: 'up-to-date' },
  download: { cause: 'extension.update.errorDownload', action: 'retry' },
  'bad-package': { cause: 'extension.update.errorBadPackage', action: 'manual' },
  write: { cause: 'extension.update.errorWrite', action: 'retry' },
};

/** The label of each action that is a step to press; `up-to-date` has none. */
export const UPDATE_ACTION_LABEL: Record<Exclude<UpdateNextAction, 'up-to-date'>, MessageKey> = {
  retry: 'extension.page.tryAgain',
  'choose-folder': 'extension.update.actionChooseAgain',
  manual: 'extension.update.actionManual',
};
