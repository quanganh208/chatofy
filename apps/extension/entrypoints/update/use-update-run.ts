import { useCallback, useEffect, useRef, useState } from 'react';
import { START_HASH, updateEntry, type UpdateRunKind } from '../../src/pages/update-steps';
import { WEB_BASE_URL } from '../../src/settings';
import { checkForUpdate, type AvailableUpdate } from '../../src/update-check';
import {
  allowWriting,
  canEditFolders,
  directoryFolder,
  loadSavedFolder,
  pickFolder,
  saveFolder,
  writeAccess,
} from '../../src/update-folder-handle';
import { UpdateFailure } from '../../src/update-package';
import { installLatest, oneAtATime } from '../../src/update-run';

/**
 * The update page's state: which folder, which step, which failure.
 *
 * Each click is the user gesture Chrome requires — the picker on the first run,
 * the permission request on later ones — and both are called before anything else
 * is awaited, which is why `run` goes straight to them. A saved folder Chrome still
 * lets this page write needs no gesture, which is what lets the popup's notice
 * start the update on arrival (`START_HASH`). The work after that is
 * `src/update-run.ts`; this only records where it is. `chrome.storage` is never
 * touched: sign-in and settings live there under the fixed extension id, and the
 * reload at the end keeps both.
 */

export type UpdatePageState =
  | { kind: 'loading' }
  | { kind: 'idle' }
  | { kind: Exclude<UpdateRunKind, 'installing' | 'done'> }
  | { kind: 'installing' | 'done'; version: string }
  | { kind: 'error'; failure: UpdateFailure };

const manifest = chrome.runtime.getManifest();
// `key` is in every build (`wxt.config.ts`); without it there is no fixed id to keep.
const running = { key: manifest.key ?? '', version: manifest.version };
const supported = () => canEditFolders() && running.key !== '';

/** Reads and clears the popup's "update on arrival" request, so a reload does not repeat it. */
function takeStartRequest(): boolean {
  if (location.hash !== START_HASH) return false;
  history.replaceState(null, '', location.pathname + location.search);
  return true;
}

export function useUpdateRun() {
  const [state, setState] = useState<UpdatePageState>(() =>
    supported()
      ? { kind: 'loading' }
      : { kind: 'error', failure: new UpdateFailure('unsupported', 'no folder access') },
  );
  const [saved, setSaved] = useState<FileSystemDirectoryHandle | null>(null);
  const [access, setAccess] = useState<PermissionState | null>(null);
  const [available, setAvailable] = useState<AvailableUpdate | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const savedRef = useRef(saved);
  savedRef.current = saved;

  // One install at a time across every button: the guard is taken synchronously in
  // the click, before the first await, so a double click cannot start a second one.
  const run = useRef(
    oneAtATime(async (chooseNew: boolean): Promise<void> => {
      try {
        if (!supported()) throw new UpdateFailure('unsupported', 'no folder access');
        let handle = chooseNew ? null : savedRef.current;
        if (handle) {
          await allowWriting(handle);
          setAccess('granted');
        } else {
          setState({ kind: 'choosing' });
          handle = await pickFolder();
          if (!handle) return setState({ kind: 'idle' });
        }
        const chosen = handle;
        setState({ kind: 'checking' });
        const version = await installLatest({
          folder: directoryFolder(chosen),
          running,
          webBaseUrl: WEB_BASE_URL,
          onStage: (next, nextVersion) => {
            if (next === 'downloading') {
              // The folder has just passed verification; remember it for next time.
              setSaved(chosen);
              setAccess('granted');
              void saveFolder(chosen);
              setState({ kind: 'downloading' });
            } else {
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
        setState({ kind: 'error', failure });
      }
    }),
  );

  useEffect(() => {
    let current = true;
    void checkForUpdate({ webBaseUrl: WEB_BASE_URL, installedVersion: running.version }).then(
      (found) => {
        if (current) setAvailable(found);
      },
    );
    if (!supported()) return;

    /** Starts the update when the entry rules say the click in the popup was enough. */
    const startIfAsked = async (handle: FileSystemDirectoryHandle | null) => {
      const startRequested = takeStartRequest();
      const granted = handle ? await writeAccess(handle) : null;
      if (!current) return;
      setAccess(granted);
      const entry = updateEntry({
        canEdit: true,
        hasSavedFolder: handle !== null,
        access: granted,
        startRequested,
      });
      if (entry === 'auto-start' && stateRef.current.kind === 'idle') void run.current(false);
    };

    void loadSavedFolder().then(async (handle) => {
      if (!current || stateRef.current.kind !== 'loading') return;
      setSaved(handle);
      setState({ kind: 'idle' });
      // Ahead of the render: an update started on arrival reads both before React
      // has drawn either.
      savedRef.current = handle;
      stateRef.current = { kind: 'idle' };
      await startIfAsked(handle);
    });
    // The popup focuses an update tab that is already open, at `START_HASH`.
    const onHash = () => {
      if (stateRef.current.kind === 'idle') void startIfAsked(savedRef.current);
    };
    window.addEventListener('hashchange', onHash);
    return () => {
      current = false;
      window.removeEventListener('hashchange', onHash);
    };
  }, []);

  const install = useCallback(() => void run.current(false), []);
  const chooseFolder = useCallback(() => void run.current(true), []);

  return { state, saved, access, available, running, install, chooseFolder };
}
