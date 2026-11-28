import { unzipSync } from 'fflate';
import { isNewerVersion } from './update-check';

/**
 * Turns a downloaded release zip into the set of files to install, or refuses it.
 *
 * Nothing is written until this has accepted the whole archive, so every refusal here
 * leaves the installed extension exactly as it was. The checks are the ones that make
 * writing safe at all:
 *
 * - Every entry sits under the one top-level folder releases are packed with,
 *   `chatofy-extension/`, which is stripped. A path that climbs (`..`), starts at a
 *   root, or carries a backslash is refused outright rather than normalised: the
 *   installer resolves each segment inside the chosen folder, and a name that needs
 *   cleaning is not one a release ever produces.
 * - The archive is bounded before it is inflated — entry count and declared size —
 *   and again after, so a zip bomb fails as "not a Chatofy update" instead of
 *   exhausting the tab.
 * - The new `manifest.json` carries the same `key` as the running extension, so the
 *   extension id — and with it sign-in and settings in `chrome.storage` — survives
 *   the reload. A different key would install a stranger over this extension.
 * - Its version is strictly newer than the running one; a reinstall or a downgrade
 *   is refused, because the web only ever offers the newest build.
 */

/** Releases unzip into one folder of this name, so unzipping over the old one replaces it. */
export const RELEASE_FOLDER = 'chatofy-extension';
export const MANIFEST_PATH = 'manifest.json';

/** The download itself; the web route refuses anything larger too. */
export const MAX_ZIP_BYTES = 20 * 1024 * 1024;
/** Unpacked size. The build is a few MB; this leaves room and still bounds a bomb. */
export const MAX_UNPACKED_BYTES = 64 * 1024 * 1024;
export const MAX_ENTRIES = 2000;

export type UpdateFailureReason =
  | 'unsupported'
  | 'permission'
  | 'wrong-folder'
  | 'foreign-files'
  | 'other-copy'
  | 'no-release'
  | 'download'
  | 'bad-package'
  | 'not-newer'
  | 'write';

/** Every way an update stops, named so the page can say which. */
export class UpdateFailure extends Error {
  constructor(
    readonly reason: UpdateFailureReason,
    message: string,
    readonly detail: Readonly<Record<string, string>> = {},
  ) {
    super(message);
    this.name = 'UpdateFailure';
  }
}

/** What identifies this extension's build: the id-fixing key and the version. */
export interface ExtensionIdentity {
  key: string;
  version: string;
}

export interface UnpackedUpdate {
  version: string;
  /** Paths relative to the extension folder, `/`-separated. */
  files: ReadonlyMap<string, Uint8Array>;
}

/** A backslash or a drive colon, which Windows reads as a path of its own, or a control character. */
function forbiddenSegment(segment: string): boolean {
  return /[\\:]/.test(segment) || [...segment].some((char) => char.charCodeAt(0) < 0x20);
}

/** The path inside the release folder, or null when it is not one a release could contain. */
export function releaseRelativePath(entryName: string): string | null {
  const prefix = `${RELEASE_FOLDER}/`;
  if (!entryName.startsWith(prefix)) return null;
  const rest = entryName.slice(prefix.length);
  if (rest === '') return null;
  const segments = rest.split('/');
  for (const segment of segments) {
    if (segment === '' || segment === '.' || segment === '..') return null;
    if (forbiddenSegment(segment)) return null;
  }
  return rest;
}

/** `manifest.json`'s key and version, or null when it is not a manifest that has both. */
export function readManifestIdentity(text: string): ExtensionIdentity | null {
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== 'object' || parsed === null) return null;
    const { key, version } = parsed as Record<string, unknown>;
    if (typeof key !== 'string' || typeof version !== 'string') return null;
    return { key, version };
  } catch {
    return null;
  }
}

function badPackage(message: string): UpdateFailure {
  return new UpdateFailure('bad-package', message);
}

/** Every file of the release in `zip`, checked against the running extension. Throws `UpdateFailure`. */
export function unpackUpdate(zip: Uint8Array, installed: ExtensionIdentity): UnpackedUpdate {
  if (zip.byteLength > MAX_ZIP_BYTES) throw badPackage('archive too large');

  let entries = 0;
  let declared = 0;
  let unzipped: Record<string, Uint8Array>;
  try {
    unzipped = unzipSync(zip, {
      filter: (file) => {
        entries += 1;
        declared += file.originalSize;
        if (entries > MAX_ENTRIES || declared > MAX_UNPACKED_BYTES) {
          throw badPackage('archive too large when unpacked');
        }
        return true;
      },
    });
  } catch (error) {
    if (error instanceof UpdateFailure) throw error;
    throw badPackage(`not a readable zip: ${(error as Error).message}`);
  }

  const files = new Map<string, Uint8Array>();
  let total = 0;
  for (const [name, bytes] of Object.entries(unzipped)) {
    // Directory entries carry no bytes; the installer creates folders from file paths.
    if (name.endsWith('/') && bytes.byteLength === 0) {
      if (name === `${RELEASE_FOLDER}/` || releaseRelativePath(name.slice(0, -1)) !== null) {
        continue;
      }
      throw badPackage(`unexpected folder ${name}`);
    }
    const path = releaseRelativePath(name);
    if (path === null) throw badPackage(`unexpected entry ${name}`);
    total += bytes.byteLength;
    if (total > MAX_UNPACKED_BYTES) throw badPackage('archive too large when unpacked');
    files.set(path, bytes);
  }

  const manifestBytes = files.get(MANIFEST_PATH);
  if (!manifestBytes) throw badPackage('no manifest.json in the release folder');
  const manifest = readManifestIdentity(new TextDecoder().decode(manifestBytes));
  if (!manifest) throw badPackage('manifest.json has no key or version');
  if (manifest.key !== installed.key) throw badPackage('manifest.json names another extension');
  if (!isNewerVersion(manifest.version, installed.version)) {
    throw new UpdateFailure('not-newer', `release ${manifest.version} is not newer`, {
      version: manifest.version,
    });
  }
  return { version: manifest.version, files };
}
