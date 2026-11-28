import type { MessageKey } from '@chatofy/i18n';
import { localizeDocument, t } from '../../src/i18n';
import { WEB_BASE_URL } from '../../src/settings';
import { checkForUpdate } from '../../src/update-check';
import {
  allowWriting,
  canEditFolders,
  directoryFolder,
  loadSavedFolder,
  pickFolder,
  saveFolder,
} from '../../src/update-folder-handle';
import { UpdateFailure, type UpdateFailureReason } from '../../src/update-package';
import { installLatest, oneAtATime } from '../../src/update-run';

/**
 * The page that installs a new release over the folder Chrome runs this extension from.
 *
 * A tab and not the popup, because the directory picker and Chrome's permission prompt
 * both take focus, and a popup that loses focus closes — taking the update with it.
 *
 * Each click is the user gesture Chrome requires: the picker on the first run, the
 * permission request on later ones, both called before anything else is awaited.
 * The work after that is in `src/update-run.ts`; this file only shows where it is.
 * `chrome.storage` is never touched: sign-in and settings live there under the fixed
 * extension id, and the reload at the end keeps both.
 */

type PageState =
  | { kind: 'idle' }
  | { kind: 'choosing' }
  | { kind: 'downloading' }
  | { kind: 'installing'; version: string }
  | { kind: 'done'; version: string }
  | { kind: 'error'; failure: UpdateFailure };

const FAILURE_KEYS: Record<UpdateFailureReason, MessageKey> = {
  unsupported: 'extension.update.errorUnsupported',
  permission: 'extension.update.errorPermission',
  'wrong-folder': 'extension.update.errorWrongFolder',
  'other-copy': 'extension.update.errorOtherCopy',
  'no-release': 'extension.update.errorNoRelease',
  'not-newer': 'extension.update.errorNoRelease',
  download: 'extension.update.errorDownload',
  'bad-package': 'extension.update.errorBadPackage',
  write: 'extension.update.errorWrite',
};

const el = <T extends HTMLElement>(id: string): T => {
  const node = document.getElementById(id);
  if (!node) throw new Error(`missing element #${id}`);
  return node as T;
};

localizeDocument();

const manifest = chrome.runtime.getManifest();
// `key` is in every build (`wxt.config.ts`); without it there is no fixed id to keep.
const running = { key: manifest.key ?? '', version: manifest.version };

const primary = el<HTMLButtonElement>('primary');
const otherFolder = el<HTMLButtonElement>('other-folder');
const folderHint = el<HTMLParagraphElement>('folder-hint');
const savedFolderLine = el<HTMLParagraphElement>('saved-folder');
const status = el<HTMLParagraphElement>('status');
const problem = el<HTMLDivElement>('problem');
el<HTMLParagraphElement>('installed').textContent = t('extension.update.installedVersion', {
  version: running.version,
});
el<HTMLAnchorElement>('manual').href = new URL('/extension#update', WEB_BASE_URL).toString();

let saved: FileSystemDirectoryHandle | null = null;
let state: PageState = { kind: 'idle' };

function render(): void {
  const busy = state.kind !== 'idle' && state.kind !== 'error';
  primary.disabled = busy;
  otherFolder.disabled = busy;
  primary.textContent = t(saved ? 'extension.update.installNow' : 'extension.update.chooseFolder');
  otherFolder.hidden = saved === null;
  folderHint.hidden = saved !== null;
  savedFolderLine.hidden = saved === null;
  if (saved)
    savedFolderLine.textContent = t('extension.update.savedFolder', { folder: saved.name });

  const line: Record<PageState['kind'], string> = {
    idle: '',
    choosing: t('extension.update.choosing'),
    downloading: t('extension.update.downloading'),
    installing: state.kind === 'installing' ? t('extension.update.installing', state) : '',
    done: state.kind === 'done' ? t('extension.update.restarting', state) : '',
    error: '',
  };
  status.textContent = line[state.kind];

  problem.hidden = state.kind !== 'error';
  if (state.kind === 'error') {
    const { reason, detail } = state.failure;
    el('problem-text').textContent = t(FAILURE_KEYS[reason], {
      ...detail,
      version: running.version,
    });
  }
}

function set(next: PageState): void {
  state = next;
  render();
}

// One install at a time across both buttons: the guard is taken synchronously in the
// click, before the first await, so a double click cannot start a second one.
const update = oneAtATime(async (chooseNew: boolean): Promise<void> => {
  try {
    if (!canEditFolders() || !running.key)
      throw new UpdateFailure('unsupported', 'no folder access');
    let handle = chooseNew ? null : saved;
    if (handle) {
      await allowWriting(handle);
    } else {
      set({ kind: 'choosing' });
      handle = await pickFolder();
      if (!handle) return set({ kind: 'idle' });
    }
    const chosen = handle;
    const version = await installLatest({
      folder: directoryFolder(chosen),
      running,
      webBaseUrl: WEB_BASE_URL,
      onStage: (stage, next) => {
        if (stage === 'downloading') {
          // The folder has just passed verification; remember it for the next update.
          saved = chosen;
          void saveFolder(chosen);
          set({ kind: 'downloading' });
        } else {
          set({ kind: 'installing', version: next ?? '' });
        }
      },
    });
    set({ kind: 'done', version });
    // Almost at once: the old build's files are already gone, so every moment the
    // old version keeps running is a chance for it to ask for one and get a 404.
    // One frame first, so "Updated" is painted before the reload closes this tab.
    requestAnimationFrame(() => setTimeout(() => chrome.runtime.reload(), 0));
  } catch (error) {
    console.warn('[chatofy] update failed', error);
    const failure =
      error instanceof UpdateFailure
        ? error
        : new UpdateFailure('write', (error as Error).message ?? String(error));
    set({ kind: 'error', failure });
  }
});

primary.addEventListener('click', () => void update(false));
otherFolder.addEventListener('click', () => void update(true));

render();

void loadSavedFolder().then((handle) => {
  if (state.kind !== 'idle') return;
  saved = handle;
  render();
});

void checkForUpdate({ webBaseUrl: WEB_BASE_URL, installedVersion: running.version }).then(
  (found) => {
    if (!found) return;
    const available = el<HTMLParagraphElement>('available');
    available.textContent = t('extension.update.available', { version: found.version });
    available.hidden = false;
  },
);
