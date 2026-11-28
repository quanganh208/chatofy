import { strToU8, zipSync, type Zippable } from 'fflate';
import { describe, expect, it, vi } from 'vitest';
import {
  applyInstall,
  planInstall,
  verifyExtensionFolder,
  type FolderEntry,
  type UpdateFolder,
} from './update-install-plan';
import { UpdateFailure, type UpdateFailureReason } from './update-package';
import { installLatest } from './update-run';

const KEY = 'MIIBIjANBgkq-this-extension';
const RUNNING = { key: KEY, version: '0.4.0' };
const manifestText = (version: string, key = KEY) => JSON.stringify({ key, version });

/**
 * A folder in memory with the same contract as the File System Access one, recording
 * every write and removal in order so the spec can read the sequence back.
 */
class MemoryFolder implements UpdateFolder {
  readonly files = new Map<string, string>();
  readonly dirs = new Set<string>();
  readonly log: string[] = [];
  failWritesOf: string | null = null;

  constructor(files: Record<string, string>) {
    for (const [path, text] of Object.entries(files)) this.put(path, text);
  }

  private put(path: string, text: string) {
    const parts = path.split('/');
    for (let index = 1; index < parts.length; index += 1)
      this.dirs.add(parts.slice(0, index).join('/'));
    this.files.set(path, text);
  }

  readText(path: string) {
    return Promise.resolve(this.files.get(path) ?? null);
  }
  list(): Promise<FolderEntry[]> {
    return Promise.resolve([
      ...[...this.dirs].map((path) => ({ path, kind: 'directory' as const })),
      ...[...this.files.keys()].map((path) => ({ path, kind: 'file' as const })),
    ]);
  }
  write(path: string, bytes: Uint8Array) {
    if (path === this.failWritesOf) return Promise.reject(new Error('disk full'));
    this.log.push(`write ${path}`);
    this.put(path, new TextDecoder().decode(bytes));
    return Promise.resolve();
  }
  remove(entry: FolderEntry) {
    this.log.push(`remove ${entry.path}`);
    const inside = (path: string) => path === entry.path || path.startsWith(`${entry.path}/`);
    for (const path of [...this.files.keys()]) if (inside(path)) this.files.delete(path);
    for (const path of [...this.dirs]) if (inside(path)) this.dirs.delete(path);
    return Promise.resolve();
  }
}

async function reason(run: () => Promise<unknown>): Promise<UpdateFailureReason> {
  const error: unknown = await run().then(
    () => new Error('expected an UpdateFailure'),
    (caught: unknown) => caught,
  );
  if (error instanceof UpdateFailure) return error.reason;
  throw error;
}

describe('planInstall', () => {
  const existing: FolderEntry[] = [
    { path: 'manifest.json', kind: 'file' },
    { path: 'background.js', kind: 'file' },
    { path: 'chunks', kind: 'directory' },
    { path: 'chunks/popup-old.js', kind: 'file' },
    { path: 'chunks/shared.js', kind: 'file' },
    { path: 'stale', kind: 'directory' },
    { path: 'stale/deep', kind: 'directory' },
    { path: 'stale/deep/file.js', kind: 'file' },
  ];

  it('writes every new file with the manifest last, and removes only what the build lacks', () => {
    const plan = planInstall(
      ['manifest.json', 'background.js', 'chunks/shared.js', 'chunks/popup-new.js'],
      existing,
    );
    expect(plan.writes).toEqual([
      'background.js',
      'chunks/popup-new.js',
      'chunks/shared.js',
      'manifest.json',
    ]);
    // A stale directory goes whole; nothing inside it is listed again.
    expect(plan.removals).toEqual([
      { path: 'chunks/popup-old.js', kind: 'file' },
      { path: 'stale', kind: 'directory' },
    ]);
  });

  it('refuses a folder where a new file would replace a directory, or the reverse', () => {
    expect(() => planInstall(['manifest.json', 'chunks'], existing)).toThrow(UpdateFailure);
    expect(() => planInstall(['manifest.json', 'background.js/x.js'], existing)).toThrow(
      UpdateFailure,
    );
  });
});

describe('verifyExtensionFolder', () => {
  it('accepts the folder holding the running key and version', async () => {
    const folder = new MemoryFolder({ 'manifest.json': manifestText('0.4.0') });
    await expect(verifyExtensionFolder(folder, RUNNING)).resolves.toBeUndefined();
  });

  it.each([
    ['no manifest', {}],
    ['a manifest that is not JSON', { 'manifest.json': 'nope' }],
    ['another extension', { 'manifest.json': manifestText('0.4.0', 'other-key') }],
  ])('refuses %s as the wrong folder', async (_label, files: Record<string, string>) => {
    expect(await reason(() => verifyExtensionFolder(new MemoryFolder(files), RUNNING))).toBe(
      'wrong-folder',
    );
  });

  it('refuses another copy of this extension at a different version', async () => {
    const folder = new MemoryFolder({ 'manifest.json': manifestText('0.3.1') });
    const error = await verifyExtensionFolder(folder, RUNNING).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(UpdateFailure);
    expect((error as UpdateFailure).reason).toBe('other-copy');
    expect((error as UpdateFailure).detail).toEqual({ folderVersion: '0.3.1' });
  });
});

describe('applyInstall', () => {
  it('writes, then removes, then writes the manifest', async () => {
    const folder = new MemoryFolder({ 'manifest.json': manifestText('0.4.0'), 'old.js': 'x' });
    const files = new Map([
      ['manifest.json', strToU8(manifestText('0.4.1'))],
      ['new.js', strToU8('y')],
    ]);
    await applyInstall(folder, files, planInstall(files.keys(), await folder.list()));
    expect(folder.log).toEqual(['write new.js', 'remove old.js', 'write manifest.json']);
    expect(folder.files.get('manifest.json')).toBe(manifestText('0.4.1'));
  });

  it('stops at a failed write with the old manifest and every old file still there', async () => {
    const folder = new MemoryFolder({ 'manifest.json': manifestText('0.4.0'), 'old.js': 'x' });
    folder.failWritesOf = 'b.js';
    const files = new Map([
      ['manifest.json', strToU8(manifestText('0.4.1'))],
      ['a.js', strToU8('a')],
      ['b.js', strToU8('b')],
    ]);
    const plan = planInstall(files.keys(), await folder.list());
    expect(await reason(() => applyInstall(folder, files, plan))).toBe('write');
    expect(folder.files.get('manifest.json')).toBe(manifestText('0.4.0'));
    expect(folder.files.get('old.js')).toBe('x');
  });
});

describe('installLatest', () => {
  function releaseZip(version: string): Uint8Array {
    const tree: Zippable = {
      'chatofy-extension/manifest.json': strToU8(manifestText(version)),
      'chatofy-extension/chunks/popup-new.js': strToU8('new'),
    };
    return zipSync(tree);
  }
  const serving = (body: Uint8Array | null, status = 200) =>
    vi.fn<typeof fetch>(() =>
      Promise.resolve(new Response(body ? new Blob([new Uint8Array(body)]) : null, { status })),
    );
  const installed = () =>
    new MemoryFolder({
      'manifest.json': manifestText('0.4.0'),
      'chunks/popup-old.js': 'old',
      '_stray/notes.txt': 'left by hand',
    });

  it('installs the newest build and reports each stage after the folder is verified', async () => {
    const folder = installed();
    const stages: string[] = [];
    const version = await installLatest({
      folder,
      running: RUNNING,
      webBaseUrl: 'https://chatofy.example',
      onStage: (stage, next) => stages.push(next ? `${stage} ${next}` : stage),
      fetchImpl: serving(releaseZip('0.4.1')),
    });
    expect(version).toBe('0.4.1');
    expect(stages).toEqual(['downloading', 'installing 0.4.1']);
    expect([...folder.files.keys()].sort()).toEqual(['chunks/popup-new.js', 'manifest.json']);
    expect(folder.log.at(-1)).toBe('write manifest.json');
  });

  it.each([
    ['the wrong folder', 'wrong-folder', serving(releaseZip('0.4.1')), 'other-key'],
    ['no release', 'no-release', serving(null, 404), KEY],
    ['a failing server', 'download', serving(null, 502), KEY],
    ['a release that is not newer', 'not-newer', serving(releaseZip('0.4.0')), KEY],
    ['a body that is not a zip', 'bad-package', serving(strToU8('<html>')), KEY],
  ])('writes nothing for %s', async (_label, expected, fetchImpl, folderKey) => {
    const folder = new MemoryFolder({
      'manifest.json': manifestText('0.4.0', folderKey),
      'chunks/popup-old.js': 'old',
    });
    const run = () =>
      installLatest({
        folder,
        running: RUNNING,
        webBaseUrl: 'https://chatofy.example',
        onStage: () => {},
        fetchImpl,
      });
    expect(await reason(run)).toBe(expected);
    expect(folder.log).toEqual([]);
  });
});
