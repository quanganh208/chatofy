import { INVENTORY_PATH, parseInventory } from './build-inventory';
import {
  MANIFEST_PATH,
  UpdateFailure,
  readManifestIdentity,
  type ExtensionIdentity,
} from './update-package';

/**
 * Writing a verified release over the folder Chrome loaded this extension from.
 *
 * The folder is reached only through `UpdateFolder`, whose paths are relative and
 * resolved one segment at a time inside the chosen directory, so nothing here can name
 * a file outside it. The real implementation sits on the File System Access API
 * (`update-folder-handle.ts`); the spec drives an in-memory one.
 *
 * What may be deleted is decided by the running build's inventory (`build-inventory.ts`),
 * never by what the folder happens to hold. Matching the running key and version proves
 * the folder is the right one, not that it holds only Chatofy: a release may have been
 * unzipped into a folder of the person's own files, and any name a build uses —
 * `report.html`, `fonts/MyFont.otf` — can be theirs too. So only a file the running
 * build listed and the new build lacks is removed, one file at a time and never a tree,
 * and a directory goes only when the old build implied it, the new one does not, and
 * nothing at all is left in it. Without an inventory nothing is removed.
 *
 * Order: every new file, then `manifest.json`, then the new inventory, then removals.
 * Chrome reads an unpacked extension's files lazily, so a write that stops part way
 * leaves the folder loadable — the old manifest, every file it names still present —
 * but mixed: the running extension already reads whichever new files landed. Only
 * installing again makes it whole, which is why the install is retried at once
 * (`update-run.ts`). The inventory follows the manifest so that it never lists the
 * new build while the folder still runs the old one; removals come last, when the new
 * build is complete, so one that fails costs nothing but an unused file. A failed
 * inventory write is not an error either, for the same reason: the next update then
 * deletes by the older list, which names only files of an older build.
 */

export interface FolderEntry {
  /** Relative to the folder, `/`-separated. */
  path: string;
  kind: 'file' | 'directory';
}

export interface UpdateFolder {
  /** The file's text, or null when there is no such file. */
  readText(path: string): Promise<string | null>;
  /** Every file and directory under the folder, at any depth. */
  list(): Promise<FolderEntry[]>;
  /** Creates missing directories along the way and replaces the file whole. */
  write(path: string, bytes: Uint8Array): Promise<void>;
  /** Removes a file, or an empty directory; never a directory with anything in it. */
  remove(entry: FolderEntry): Promise<void>;
}

export interface InstallPlan {
  /** Every new file, then `manifest.json`, then the inventory. */
  writes: string[];
  /** Files first, then emptied directories deepest first. */
  removals: FolderEntry[];
}

/**
 * Paths compared the way the folder's file system may: Windows and macOS do not tell
 * `Chunks/a.js` from `chunks/a.js`, so the plan never treats the two as different files.
 */
const fold = (path: string) => path.toLowerCase();

function ancestors(path: string): string[] {
  const parts = path.split('/');
  return parts.slice(0, -1).map((_, index) => parts.slice(0, index + 1).join('/'));
}

const LAST_WRITES = [MANIFEST_PATH, INVENTORY_PATH];

/**
 * What to write and what to remove to install `newPaths` over `existing`, removing
 * only what `oldInventory` — the running build's list, or null when it has none —
 * names and the new build lacks.
 *
 * Throws `wrong-folder` when a new file would land where the folder has a directory,
 * or a new directory where it has a file: no real folder of this extension looks like
 * that, and resolving it would mean removing something not known to be ours.
 */
export function planInstall(
  newPaths: Iterable<string>,
  oldInventory: readonly string[] | null,
  existing: readonly FolderEntry[],
): InstallPlan {
  const files = new Set(newPaths);
  const newFiles = new Set([...files].map(fold));
  const newDirectories = new Set([...newFiles].flatMap(ancestors));

  for (const entry of existing) {
    const path = fold(entry.path);
    const clash = entry.kind === 'directory' ? newFiles.has(path) : newDirectories.has(path);
    if (clash) {
      throw new UpdateFailure('wrong-folder', `${entry.path} is a ${entry.kind} in the folder`);
    }
  }

  const writes = [...files].filter((path) => !LAST_WRITES.includes(path)).sort();
  for (const path of LAST_WRITES) if (files.has(path)) writes.push(path);

  if (!oldInventory) return { writes, removals: [] };

  // The old inventory is matched exactly: it was written from the build's own output,
  // so its spelling is the one on disk. Folding it would let `old.js` in the list take
  // the person's `OLD.js` on a case-sensitive disk. Folding is only for asking whether
  // the new build has a path, where keeping too much is the safe mistake.
  const oldFiles = new Set(oldInventory);
  const oldDirectories = new Set(oldInventory.flatMap(ancestors));
  const staleFiles = existing
    .filter(
      (entry) =>
        entry.kind === 'file' && oldFiles.has(entry.path) && !newFiles.has(fold(entry.path)),
    )
    .sort((a, b) => a.path.localeCompare(b.path));

  // Deepest first, so a directory is judged after everything inside it.
  const depth = (path: string) => path.split('/').length;
  const candidates = existing
    .filter(
      (entry) =>
        entry.kind === 'directory' &&
        oldDirectories.has(entry.path) &&
        !newDirectories.has(fold(entry.path)),
    )
    .sort((a, b) => depth(b.path) - depth(a.path) || a.path.localeCompare(b.path));
  const gone = new Set(staleFiles.map((entry) => entry.path));
  const emptied: FolderEntry[] = [];
  for (const directory of candidates) {
    const prefix = `${directory.path}/`;
    const keepsSomething = existing.some(
      (entry) => entry.path.startsWith(prefix) && !gone.has(entry.path),
    );
    if (keepsSomething) continue;
    gone.add(directory.path);
    emptied.push(directory);
  }

  return { writes, removals: [...staleFiles, ...emptied] };
}

/**
 * Checks that `folder` is the one Chrome runs this extension from: its manifest has the
 * running extension's key, so it is this extension and not another, and the running
 * version, so it is the copy Chrome loaded and not an older or newer one beside it.
 */
export async function verifyExtensionFolder(
  folder: UpdateFolder,
  running: ExtensionIdentity,
): Promise<void> {
  const text = await folder.readText(MANIFEST_PATH);
  const manifest = text === null ? null : readManifestIdentity(text);
  if (!manifest || manifest.key !== running.key) {
    throw new UpdateFailure('wrong-folder', 'the folder holds no manifest with this key');
  }
  if (manifest.version !== running.version) {
    throw new UpdateFailure('other-copy', `the folder holds ${manifest.version}`, {
      folderVersion: manifest.version,
    });
  }
}

/** The running build's inventory in `folder`, or null when it has none it can trust. */
export async function readInventory(folder: UpdateFolder): Promise<string[] | null> {
  const text = await folder.readText(INVENTORY_PATH);
  if (text === null) return null;
  const paths = parseInventory(text);
  if (!paths)
    console.warn('[chatofy] the folder’s build-files.json is unreadable; removing nothing');
  return paths;
}

/**
 * Carries out `plan`: every write in order, then the removals.
 *
 * A failed write throws `write`, except the inventory's. That one and a failed removal
 * are only logged: by then the new build is complete, and what is left behind is an
 * unused file, or a next update that removes less.
 */
export async function applyInstall(
  folder: UpdateFolder,
  files: ReadonlyMap<string, Uint8Array>,
  plan: InstallPlan,
): Promise<void> {
  for (const path of plan.writes) {
    const bytes = files.get(path);
    if (!bytes) throw new UpdateFailure('write', `${path} is not in the release`);
    try {
      await folder.write(path, bytes);
    } catch (error) {
      // The inventory lands after the manifest, when the new build is complete and
      // loadable; missing it only means the next update removes less.
      if (path === INVENTORY_PATH) {
        console.warn('[chatofy] could not write build-files.json', error);
        continue;
      }
      throw new UpdateFailure('write', `writing ${path}: ${(error as Error).message}`);
    }
  }
  for (const entry of plan.removals) {
    try {
      await folder.remove(entry);
    } catch (error) {
      console.warn(`[chatofy] could not remove ${entry.path}`, error);
    }
  }
}
