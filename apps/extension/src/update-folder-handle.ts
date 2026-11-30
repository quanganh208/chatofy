import { UpdateFailure } from './update-package';
import type { FolderEntry, UpdateFolder } from './update-install-plan';

/**
 * The extension's own folder, through the File System Access API, and the memory of
 * which folder that is.
 *
 * An extension cannot find out where Chrome loaded it from, so the person points at
 * the folder once with a directory picker. The handle is kept in IndexedDB — a
 * `FileSystemDirectoryHandle` is structured-cloneable, and `chrome.storage` cannot
 * hold one — so the next update needs only Chrome's permission prompt, not the picker.
 *
 * Paths are resolved one segment at a time from the chosen handle with
 * `getDirectoryHandle` / `getFileHandle`, which accept a single name and never `..`,
 * so no path can reach outside that folder whatever it contains.
 */

// The parts of the File System Access API that TypeScript's DOM library does not
// declare yet. Chromium-only, which is the only browser this extension ships for.
declare global {
  interface FileSystemHandlePermissionDescriptor {
    mode?: 'read' | 'readwrite';
  }
  interface FileSystemHandle {
    queryPermission(descriptor?: FileSystemHandlePermissionDescriptor): Promise<PermissionState>;
    requestPermission(descriptor?: FileSystemHandlePermissionDescriptor): Promise<PermissionState>;
  }
  interface Window {
    showDirectoryPicker?: (options?: {
      id?: string;
      mode?: 'read' | 'readwrite';
    }) => Promise<FileSystemDirectoryHandle>;
  }
}

const READWRITE: FileSystemHandlePermissionDescriptor = { mode: 'readwrite' };

function split(path: string): { dirs: string[]; name: string } {
  const parts = path.split('/');
  const name = parts.pop();
  if (!name) throw new Error(`empty path ${path}`);
  return { dirs: parts, name };
}

async function directoryAt(
  root: FileSystemDirectoryHandle,
  dirs: readonly string[],
  create: boolean,
): Promise<FileSystemDirectoryHandle> {
  let current = root;
  for (const dir of dirs) current = await current.getDirectoryHandle(dir, { create });
  return current;
}

async function collect(
  dir: FileSystemDirectoryHandle,
  prefix: string,
  into: FolderEntry[],
): Promise<void> {
  for await (const handle of dir.values()) {
    const path = prefix + handle.name;
    if (handle.kind === 'directory') {
      into.push({ path, kind: 'directory' });
      await collect(handle, `${path}/`, into);
    } else {
      into.push({ path, kind: 'file' });
    }
  }
}

/** `UpdateFolder` over a directory the person picked. */
export function directoryFolder(root: FileSystemDirectoryHandle): UpdateFolder {
  return {
    async readText(path) {
      const { dirs, name } = split(path);
      try {
        const dir = await directoryAt(root, dirs, false);
        const file = await (await dir.getFileHandle(name)).getFile();
        return await file.text();
      } catch (error) {
        if ((error as DOMException).name === 'NotFoundError') return null;
        throw error;
      }
    },
    async list() {
      const entries: FolderEntry[] = [];
      await collect(root, '', entries);
      return entries;
    },
    async write(path, bytes) {
      const { dirs, name } = split(path);
      const dir = await directoryAt(root, dirs, true);
      const writable = await (await dir.getFileHandle(name, { create: true })).createWritable();
      try {
        // A copy into a plain ArrayBuffer: the stream takes `BufferSource`, and a
        // `Uint8Array` view over shared memory is not one.
        await writable.write(new Uint8Array(bytes));
        // Chrome writes to a swap file and moves it into place on close, so each file
        // is replaced whole or not at all.
        await writable.close();
      } catch (error) {
        await writable.abort().catch(() => undefined);
        throw error;
      }
    },
    async remove(entry) {
      const { dirs, name } = split(entry.path);
      const dir = await directoryAt(root, dirs, false);
      // Never recursive: a directory that still holds anything is refused by Chrome
      // rather than emptied, so nothing the plan did not name can go with it.
      await dir.removeEntry(name);
    },
  };
}

/** Whether this browser lets a page edit a folder at all; Brave, for one, turns it off. */
export function canEditFolders(): boolean {
  return typeof window.showDirectoryPicker === 'function';
}

/**
 * Opens the directory picker. Must run inside the click that asked for it: Chrome
 * refuses the picker once the gesture has been spent on an earlier `await`.
 * Null when the person closed the picker without choosing.
 */
export async function pickFolder(): Promise<FileSystemDirectoryHandle | null> {
  if (!window.showDirectoryPicker) throw new UpdateFailure('unsupported', 'no directory picker');
  try {
    return await window.showDirectoryPicker({ id: 'chatofy-extension', mode: 'readwrite' });
  } catch (error) {
    if ((error as DOMException).name === 'AbortError') return null;
    throw new UpdateFailure('permission', `picker failed: ${(error as Error).message}`);
  }
}

/**
 * Whether Chrome still lets this page write `handle`, without asking: `granted`
 * means an update can start with no prompt. Null when the question itself fails —
 * a handle whose folder was moved or deleted — which the page treats as "ask".
 */
export async function writeAccess(
  handle: FileSystemDirectoryHandle,
): Promise<PermissionState | null> {
  try {
    return await handle.queryPermission(READWRITE);
  } catch {
    return null;
  }
}

/** Asks for write access to a remembered folder; inside a click, like the picker. */
export async function allowWriting(handle: FileSystemDirectoryHandle): Promise<void> {
  let state = await handle.queryPermission(READWRITE);
  if (state !== 'granted') state = await handle.requestPermission(READWRITE);
  if (state !== 'granted') throw new UpdateFailure('permission', `write access ${state}`);
}

const DB_NAME = 'chatofy-updater';
const STORE = 'folders';
const FOLDER_KEY = 'extension';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('indexedDB.open failed'));
  });
}

async function inStore<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = run(db.transaction(STORE, mode).objectStore(STORE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
    });
  } finally {
    db.close();
  }
}

/** The folder chosen last time, or null — also when IndexedDB cannot be read. */
export async function loadSavedFolder(): Promise<FileSystemDirectoryHandle | null> {
  try {
    const value: unknown = await inStore('readonly', (store) => store.get(FOLDER_KEY));
    return value instanceof FileSystemDirectoryHandle ? value : null;
  } catch {
    return null;
  }
}

/** Remembers a folder that passed verification. Losing it only means picking again. */
export async function saveFolder(handle: FileSystemDirectoryHandle): Promise<void> {
  try {
    await inStore('readwrite', (store) => store.put(handle, FOLDER_KEY));
  } catch (error) {
    console.warn('[chatofy] could not remember the extension folder', error);
  }
}
