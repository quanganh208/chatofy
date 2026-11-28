import { downloadLatestZip } from './update-download';
import {
  applyInstall,
  planInstall,
  verifyExtensionFolder,
  type UpdateFolder,
} from './update-install-plan';
import { UpdateFailure, unpackUpdate, type ExtensionIdentity } from './update-package';

/**
 * One update, from a chosen folder to new files on disk.
 *
 * Everything that can refuse — the folder, the download, the archive, the plan —
 * runs before the first write, so a failure before `installing` is reported leaves
 * the folder untouched. A write that fails part way leaves old and new files mixed,
 * which the running extension already reads, so the install is retried once at once
 * from a fresh listing; only a second failure reaches the caller. Reloading is the
 * caller's: it ends this page.
 */

export type UpdateStage = 'downloading' | 'installing';

/** Wraps a folder read that failed for a reason other than a refusal already named. */
async function reading<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof UpdateFailure) throw error;
    throw new UpdateFailure('permission', `reading the folder: ${(error as Error).message}`);
  }
}

/** The version installed. Throws `UpdateFailure`. */
export async function installLatest({
  folder,
  running,
  webBaseUrl,
  onStage,
  fetchImpl,
}: {
  folder: UpdateFolder;
  running: ExtensionIdentity;
  webBaseUrl: string;
  onStage: (stage: UpdateStage, version?: string) => void;
  fetchImpl?: typeof fetch;
}): Promise<string> {
  await reading(() => verifyExtensionFolder(folder, running));
  onStage('downloading');
  const zip = await downloadLatestZip(webBaseUrl, fetchImpl);
  const update = unpackUpdate(zip, running);
  const plan = async () => planInstall(update.files.keys(), await reading(() => folder.list()));
  const first = await plan();
  onStage('installing', update.version);
  try {
    await applyInstall(folder, update.files, first);
  } catch (error) {
    if (!(error instanceof UpdateFailure) || error.reason !== 'write') throw error;
    console.warn('[chatofy] update write failed, retrying once', error);
    await applyInstall(folder, update.files, await plan());
  }
  return update.version;
}
