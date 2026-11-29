import type { MessageKey } from '@chatofy/i18n';
import type { UpdateFailureReason } from './update-package';

/**
 * What the update page says for each way an update stops: one sentence for what
 * happened, and the one next step that can get past it. Never a dead end — the
 * last resort, updating by hand, is always a step.
 *
 * - `retry` for a stop the same folder may get past: the network, nothing newer
 *   on the server yet, a write that failed part way.
 * - `choose-folder` when the folder itself was the problem, or Chrome refused
 *   it: the picker asks Chrome afresh, which a refused permission on a remembered
 *   folder may not.
 * - `manual` when nothing this page can do will help: the browser cannot edit
 *   folders, or the download is not an update this page can install.
 */

export type UpdateNextAction = 'retry' | 'choose-folder' | 'manual';

export const UPDATE_FAILURE_VIEW: Record<
  UpdateFailureReason,
  { cause: MessageKey; action: UpdateNextAction }
> = {
  unsupported: { cause: 'extension.update.errorUnsupported', action: 'manual' },
  permission: { cause: 'extension.update.errorPermission', action: 'choose-folder' },
  'wrong-folder': { cause: 'extension.update.errorWrongFolder', action: 'choose-folder' },
  'other-copy': { cause: 'extension.update.errorOtherCopy', action: 'choose-folder' },
  'no-release': { cause: 'extension.update.errorNoRelease', action: 'retry' },
  'not-newer': { cause: 'extension.update.errorNoRelease', action: 'retry' },
  download: { cause: 'extension.update.errorDownload', action: 'retry' },
  'bad-package': { cause: 'extension.update.errorBadPackage', action: 'manual' },
  write: { cause: 'extension.update.errorWrite', action: 'retry' },
};

export const UPDATE_ACTION_LABEL: Record<UpdateNextAction, MessageKey> = {
  retry: 'extension.page.tryAgain',
  'choose-folder': 'extension.update.actionChooseAgain',
  manual: 'extension.update.actionManual',
};
