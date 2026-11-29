import { useCallback, useEffect, useRef, useState } from 'react';
import { WEB_BASE_URL } from '../../src/settings';
import { checkForUpdate, type AvailableUpdate } from '../../src/update-check';
import {
  allowWriting,
  canEditFolders,
  directoryFolder,
  loadSavedFolder,
  pickFolder,
  saveFolder,
} from '../../src/update-folder-handle';
import { UpdateFailure } from '../../src/update-package';
import { installLatest, oneAtATime } from '../../src/update-run';

/**
 * The update page's state: which folder, which stage, which failure.
 *
 * Each click is the user gesture Chrome requires — the picker on the first run,
 * the permission request on later ones — and both are called before anything else
 * is awaited, which is why `run` goes straight to them. The work after that is
 * `src/update-run.ts`; this only records where it is. `chrome.storage` is never
 * touched: sign-in and settings live there under the fixed extension id, and the
 * reload at the end keeps both.
 *
 * `failedAt` names the stage a failure stopped in, so the page can mark that step
 * rather than only print the error: a folder refused before the download leaves
 * every step waiting, a failed download marks the download, a failed write marks
 * the copy.
 */

export type UpdateStage = 'download' | 'copy';

export type UpdatePageState =
  | { kind: 'idle' }
  | { kind: 'choosing' }
  | { kind: 'downloading' }
  | { kind: 'installing'; version: string }
  | { kind: 'done'; version: string }
  | { kind: 'error'; failure: UpdateFailure; failedAt: UpdateStage | null };

const manifest = chrome.runtime.getManifest();
// `key` is in every build (`wxt.config.ts`); without it there is no fixed id to keep.
const running = { key: manifest.key ?? '', version: manifest.version };

export function useUpdateRun() {
  const [state, setState] = useState<UpdatePageState>({ kind: 'idle' });
  const [saved, setSaved] = useState<FileSystemDirectoryHandle | null>(null);
  const [available, setAvailable] = useState<AvailableUpdate | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const savedRef = useRef(saved);
  savedRef.current = saved;

  useEffect(() => {
    void loadSavedFolder().then((handle) => {
      if (stateRef.current.kind === 'idle') setSaved(handle);
    });
    void checkForUpdate({ webBaseUrl: WEB_BASE_URL, installedVersion: running.version }).then(
      setAvailable,
    );
  }, []);

  // One install at a time across both buttons: the guard is taken synchronously in
  // the click, before the first await, so a double click cannot start a second one.
  const run = useRef(
    oneAtATime(async (chooseNew: boolean): Promise<void> => {
      let stage: UpdateStage | null = null;
      try {
        if (!canEditFolders() || !running.key)
          throw new UpdateFailure('unsupported', 'no folder access');
        let handle = chooseNew ? null : savedRef.current;
        if (handle) {
          await allowWriting(handle);
        } else {
          setState({ kind: 'choosing' });
          handle = await pickFolder();
          if (!handle) return setState({ kind: 'idle' });
        }
        const chosen = handle;
        const version = await installLatest({
          folder: directoryFolder(chosen),
          running,
          webBaseUrl: WEB_BASE_URL,
          onStage: (next, nextVersion) => {
            if (next === 'downloading') {
              // The folder has just passed verification; remember it for next time.
              stage = 'download';
              setSaved(chosen);
              void saveFolder(chosen);
              setState({ kind: 'downloading' });
            } else {
              stage = 'copy';
              setState({ kind: 'installing', version: nextVersion ?? '' });
            }
          },
        });
        setState({ kind: 'done', version });
        // Almost at once: the old build's files are already gone, so every moment
        // the old version keeps running is a chance for it to ask for one and get a
        // 404. One frame first, so "Updated" is painted before the reload closes
        // this tab.
        requestAnimationFrame(() => setTimeout(() => chrome.runtime.reload(), 0));
      } catch (error) {
        console.warn('[chatofy] update failed', error);
        const failure =
          error instanceof UpdateFailure
            ? error
            : new UpdateFailure('write', (error as Error).message ?? String(error));
        setState({ kind: 'error', failure, failedAt: stage });
      }
    }),
  );

  const install = useCallback(() => void run.current(false), []);
  const chooseOther = useCallback(() => void run.current(true), []);

  return { state, saved, available, running, install, chooseOther };
}
