#!/usr/bin/env node
// Copies the packages the Prisma CLI needs to run a service's migrations, and
// nothing else, out of an installed workspace into a standalone tree:
//
//   node scripts/collect-migrate-image-packages.mjs <out-dir> prisma dotenv @prisma/adapter-pg
//
// Run from apps/api after `pnpm install`. The migrate image is built from what
// this writes, so its packages are the ones the frozen lockfile resolved (and
// pnpm's release-age gate admitted), not a second, unpinned npm install.
//
// It walks pnpm's isolated layout. Each package lives at
// node_modules/.pnpm/<entry>/node_modules/<name>, and its dependencies are the
// symlinks beside it in that same node_modules directory. Starting from the
// named packages, it collects every <entry> reachable that way, copies those
// directories as they are (relative symlinks included), and links the named
// packages at <out-dir>/node_modules/<name>. Whatever the install placed inside
// a package, such as the schema engine @prisma/engines downloads, comes along.
import fs from 'node:fs';
import path from 'node:path';

const [outDir, ...roots] = process.argv.slice(2);
if (!outDir || roots.length === 0) {
  console.error(
    'usage: collect-migrate-image-packages.mjs <out-dir> <package>...',
  );
  process.exit(2);
}

const STORE_MARKER = `${path.sep}.pnpm${path.sep}`;

/** `<store>/<entry>` for a package's real path, or a thrown error. */
function storeEntryOf(realPath) {
  const at = realPath.lastIndexOf(STORE_MARKER);
  if (at < 0) {
    throw new Error(`${realPath} is not inside a pnpm virtual store`);
  }
  const store = realPath.slice(0, at + STORE_MARKER.length - 1);
  const entry = realPath.slice(at + STORE_MARKER.length).split(path.sep)[0];
  return { store, entry };
}

/** The real paths of the packages linked beside <entry>'s own package. */
function siblingPackages(store, entry) {
  const dir = path.join(store, entry, 'node_modules');
  const found = [];
  for (const name of fs.readdirSync(dir)) {
    if (name === '.bin') continue;
    const names = name.startsWith('@')
      ? fs.readdirSync(path.join(dir, name)).map((n) => path.join(name, n))
      : [name];
    for (const n of names) found.push(fs.realpathSync(path.join(dir, n)));
  }
  return found;
}

let store;
const entries = new Set();
const queue = roots.map((name) =>
  fs.realpathSync(path.join(process.cwd(), 'node_modules', name)),
);
const rootPaths = new Map(roots.map((name, i) => [name, queue[i]]));

while (queue.length > 0) {
  const real = queue.pop();
  const found = storeEntryOf(real);
  if (store && found.store !== store) {
    throw new Error(`${real} is in a second store, not ${store}`);
  }
  store = found.store;
  if (entries.has(found.entry)) continue;
  entries.add(found.entry);
  queue.push(...siblingPackages(store, found.entry));
}

const outStore = path.join(outDir, 'node_modules', '.pnpm');
fs.mkdirSync(outStore, { recursive: true });
for (const entry of entries) {
  fs.cpSync(path.join(store, entry), path.join(outStore, entry), {
    recursive: true,
    verbatimSymlinks: true,
  });
}
for (const [name, real] of rootPaths) {
  const link = path.join(outDir, 'node_modules', name);
  fs.mkdirSync(path.dirname(link), { recursive: true });
  const target = path.join(outStore, path.relative(store, real));
  fs.symlinkSync(path.relative(path.dirname(link), target), link);
}
console.log(`copied ${entries.size} store entries for ${roots.join(', ')}`);
