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
 * Order is what keeps a half-finished install loadable. Chrome reads `manifest.json`
 * first and everything else through it, so the new manifest is written last: until it
 * lands, the folder still describes the old version, and every file the old manifest
 * names is still there because nothing is removed until all new files are written.
 * Stale files go before the manifest so that the folder the new manifest describes is
 * exactly the new build — an old file left behind cannot shadow anything, but a stray
 * name starting with `_` is one Chrome refuses to load.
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

function ancestors(path: string): string[] {
  const parts = path.split('/');
  return parts.slice(0, -1).map((_, index) => parts.slice(0, index + 1).join('/'));
}

/**
 * What to write and what to remove to turn `existing` into exactly `newPaths`.
 *
 * Throws when a new file would land where the folder has a directory, or a new
 * directory where it has a file: resolving that means removing before writing, which
 * breaks the guarantee above, and no real folder of this extension looks like that.
 */
export function planInstall(
  newPaths: Iterable<string>,
  existing: readonly FolderEntry[],
): InstallPlan {
  const files = new Set(newPaths);
  const directories = new Set([...files].flatMap(ancestors));

  for (const entry of existing) {
    const clash = entry.kind === 'directory' ? files.has(entry.path) : directories.has(entry.path);
    if (clash) {
      throw new UpdateFailure('wrong-folder', `${entry.path} is a ${entry.kind} in the folder`);
    }
  }

  const stale = existing.filter((entry) =>
    entry.kind === 'file' ? !files.has(entry.path) : !directories.has(entry.path),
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

/** Carries out `plan`: every new file but the manifest, then removals, then the manifest. */
export async function applyInstall(
  folder: UpdateFolder,
  files: ReadonlyMap<string, Uint8Array>,
  plan: InstallPlan,
): Promise<void> {
  const step = async (label: string, run: () => Promise<void>) => {
    try {
      await run();
    } catch (error) {
      throw new UpdateFailure('write', `${label}: ${(error as Error).message}`);
    }
  };
  const write = (path: string) => {
    const bytes = files.get(path);
    if (!bytes) throw new UpdateFailure('write', `${path} is not in the release`);
    return step(`writing ${path}`, () => folder.write(path, bytes));
  };

  const manifestLast = plan.writes.at(-1) === MANIFEST_PATH;
  const body = manifestLast ? plan.writes.slice(0, -1) : plan.writes;
  for (const path of body) await write(path);
  for (const entry of plan.removals)
    await step(`removing ${entry.path}`, () => folder.remove(entry));
  if (manifestLast) await write(MANIFEST_PATH);
}
