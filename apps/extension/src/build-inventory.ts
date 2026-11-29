/**
 * The list of files a build emitted, shipped inside the build as `build-files.json`.
 *
 * The updater deletes a file only when the build that is running listed it and the
 * new build does not have it. Anything else in the folder — a person's own files, an
 * older flat release unzipped beside them, a swap file Chrome left behind — is never
 * Chatofy's to remove, whatever its name or wherever it sits. `wxt.config.ts` writes
 * the list once the build is done, so `wxt build` and `wxt zip` both carry it.
 *
 * A plain sorted JSON array of `/`-separated paths relative to the build root, without
 * the inventory itself.
 */

export const INVENTORY_PATH = 'build-files.json';

/** The inventory's text for `paths`; sorted, so two builds of the same tree compare equal. */
export function serializeInventory(paths: Iterable<string>): string {
  const files = [...new Set(paths)].filter((path) => path !== INVENTORY_PATH).sort();
  return `${JSON.stringify(files, null, 2)}\n`;
}

/** A path an inventory may name: relative, `/`-separated, with no empty, `.` or `..` part. */
function isInventoryPath(path: string): boolean {
  if (path === '' || /[\\:]/.test(path)) return false;
  return path
    .split('/')
    .every(
      (segment) =>
        segment !== '' &&
        segment !== '.' &&
        segment !== '..' &&
        [...segment].every((char) => char.charCodeAt(0) >= 0x20),
    );
}

/**
 * The paths in an inventory's text, or null when it is not one. A partly valid list
 * is refused whole: a list that cannot be trusted entirely says nothing safe to delete.
 */
export function parseInventory(text: string): string[] | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!Array.isArray(parsed)) return null;
  const paths: string[] = [];
  for (const item of parsed) {
    if (typeof item !== 'string' || !isInventoryPath(item)) return null;
    paths.push(item);
  }
  return paths;
}
