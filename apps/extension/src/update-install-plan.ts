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
 * The folder must hold nothing but a Chatofy build. Matching the running key and
 * version proves it is the right folder, not that it is only that: someone may have
 * unzipped the release into a folder that also holds their own files. Every top-level
 * entry must therefore be a name a build can contain, or the update is refused before
 * anything is written — removing what the new build lacks would otherwise delete
 * those files. The litter operating systems leave in folders (`.DS_Store`, `Thumbs.db`,
 * `desktop.ini`) is allowed and never touched.
 *
 * Order: every new file, the new `manifest.json` last, then the old files the new build
 * no longer has. Chrome reads an unpacked extension's files lazily, so a write that
 * stops part way leaves the folder loadable — the old manifest, every file it names
 * still present — but mixed: the running extension already reads whichever new files
 * landed. Only installing again makes it whole, which is why the page retries a failed
 * write at once. Removals come after the manifest, when the new build is complete, so a
 * removal that fails costs nothing but an unused file.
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
  /** Removes a file, or a directory with everything in it. */
  remove(entry: FolderEntry): Promise<void>;
}

export interface InstallPlan {
  /** Every new file, `manifest.json` last. */
  writes: string[];
  /** Topmost entries the new build does not contain; a removed directory takes its contents. */
  removals: FolderEntry[];
}

/**
 * Top-level directories a WXT build of this extension emits, whether or not the new
 * build still has them: `public/` (fonts, icon, worklets), `_locales`, and WXT's own.
 */
const BUILD_DIRECTORIES = [
  '_locales',
  'assets',
  'chunks',
  'content-scripts',
  'fonts',
  'icon',
  'worklets',
];
/** Top-level files a build emits: the manifest and each entrypoint's page, script or style. */
const BUILD_FILE = /^(manifest\.json|[^/]+\.(html|js|css))$/i;

/** What the operating system leaves in a folder by itself; never part of a build. */
const OS_LITTER = new Set(['.ds_store', 'thumbs.db', 'desktop.ini']);

const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1);
const isLitter = (path: string) => OS_LITTER.has(nameOf(path).toLowerCase());

/**
 * Paths compared the way the folder's file system may: Windows and macOS do not tell
 * `Chunks/a.js` from `chunks/a.js`, so the plan never treats the two as different files.
 */
const fold = (path: string) => path.toLowerCase();

function ancestors(path: string): string[] {
  const parts = path.split('/');
  return parts.slice(0, -1).map((_, index) => parts.slice(0, index + 1).join('/'));
}

/** The first top-level entry no Chatofy build could have put there, or null. */
function foreignEntry(newPaths: ReadonlySet<string>, existing: readonly FolderEntry[]) {
  const allowed = new Set([
    ...BUILD_DIRECTORIES,
    ...[...newPaths].map((path) => path.split('/')[0] ?? path),
  ]);
  return (
    existing.find(
      (entry) =>
        !entry.path.includes('/') &&
        !isLitter(entry.path) &&
        !allowed.has(fold(entry.path)) &&
        !(entry.kind === 'file' && BUILD_FILE.test(entry.path)),
    ) ?? null
  );
}

/**
 * What to write and what to remove to turn `existing` into exactly `newPaths`.
 *
 * Throws `foreign-files` when the folder holds something a build could not contain
 * (see the header), and `wrong-folder` when a new file would land where the folder has
 * a directory, or a new directory where it has a file: no real folder of this
 * extension looks like either.
 */
export function planInstall(
  newPaths: Iterable<string>,
  existing: readonly FolderEntry[],
): InstallPlan {
  const files = new Set(newPaths);
  const foldedFiles = new Set([...files].map(fold));
  const foldedDirectories = new Set([...foldedFiles].flatMap(ancestors));

  const foreign = foreignEntry(foldedFiles, existing);
  if (foreign) {
    throw new UpdateFailure('foreign-files', `${foreign.path} is not part of a build`, {
      entry: foreign.path,
    });
  }

  const ours = existing.filter((entry) => !isLitter(entry.path));
  for (const entry of ours) {
    const path = fold(entry.path);
    const clash = entry.kind === 'directory' ? foldedFiles.has(path) : foldedDirectories.has(path);
    if (clash) {
      throw new UpdateFailure('wrong-folder', `${entry.path} is a ${entry.kind} in the folder`);
    }
  }

  const stale = ours.filter((entry) =>
    entry.kind === 'file'
      ? !foldedFiles.has(fold(entry.path))
      : !foldedDirectories.has(fold(entry.path)),
  );
  const staleDirectories = new Set(
    stale.filter((entry) => entry.kind === 'directory').map((entry) => entry.path),
  );
  const removals = stale
    .filter((entry) => !ancestors(entry.path).some((dir) => staleDirectories.has(dir)))
    .sort((a, b) => a.path.localeCompare(b.path));

  const writes = [...files].filter((path) => path !== MANIFEST_PATH).sort();
  if (files.has(MANIFEST_PATH)) writes.push(MANIFEST_PATH);
  return { writes, removals };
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

/**
 * Carries out `plan`: every write in order (the manifest last), then the removals.
 *
 * A failed write throws `write`. A failed removal is only logged: by then the new
 * build is complete, and the file left behind is one nothing loads.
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
