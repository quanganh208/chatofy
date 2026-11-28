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
  /** How many writes of `failWritesOf` fail before it starts working. */
  failuresLeft = Infinity;
  failRemovals = false;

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
    if (path === this.failWritesOf && this.failuresLeft > 0) {
      this.failuresLeft -= 1;
      this.log.push(`fail ${path}`);
      return Promise.reject(new Error('disk full'));
    }
    this.log.push(`write ${path}`);
    this.put(path, new TextDecoder().decode(bytes));
    return Promise.resolve();
  }
  remove(entry: FolderEntry) {
    if (this.failRemovals) return Promise.reject(new Error('in use'));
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
    // A directory builds used to emit and this one does not.
    { path: 'worklets', kind: 'directory' },
    { path: 'worklets/deep', kind: 'directory' },
    { path: 'worklets/deep/file.js', kind: 'file' },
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
      { path: 'worklets', kind: 'directory' },
    ]);
  });

  it('compares paths without case, so a file the new build has is never removed', () => {
    const plan = planInstall(
      ['manifest.json', 'chunks/shared.js'],
      [
        { path: 'Manifest.json', kind: 'file' },
        { path: 'Chunks', kind: 'directory' },
        { path: 'Chunks/Shared.JS', kind: 'file' },
      ],
    );
    expect(plan.removals).toEqual([]);
  });

  it('leaves what the operating system put in the folder alone', () => {
    const plan = planInstall(
      ['manifest.json', 'chunks/shared.js'],
      [
        { path: 'manifest.json', kind: 'file' },
        { path: '.DS_Store', kind: 'file' },
        { path: 'desktop.ini', kind: 'file' },
        { path: 'chunks', kind: 'directory' },
        { path: 'chunks/Thumbs.db', kind: 'file' },
      ],
    );
    expect(plan.removals).toEqual([]);
  });

  it('accepts every top-level name a build emits, and any the new build brings', () => {
    const plan = planInstall(
      ['manifest.json', 'captions/x.js'],
      [
        'manifest.json',
        'background.js',
        'popup.html',
        'popup.css',
        '_locales/en/messages.json',
        'assets/a.css',
        'chunks/a.js',
        'content-scripts/a.js',
        'fonts/a.woff2',
        'icon/16.png',
        'worklets/a.js',
        'captions/old.js',
      ].map((path) => ({ path, kind: 'file' as const })),
    );
    expect(plan.removals.map((entry) => entry.path)).toContain('background.js');
  });

  it.each([
    ['a folder of photos', { path: 'Photos', kind: 'directory' as const }],
    ['a document', { path: 'notes.txt', kind: 'file' as const }],
    ['a directory named like a script', { path: 'tool.js', kind: 'directory' as const }],
  ])('refuses a folder that also holds %s', (_label, entry) => {
    const run = () =>
      planInstall(['manifest.json'], [{ path: 'manifest.json', kind: 'file' }, entry]);
    expect(run).toThrow(UpdateFailure);
    try {
      run();
    } catch (error) {
      expect((error as UpdateFailure).reason).toBe('foreign-files');
      expect((error as UpdateFailure).detail).toEqual({ entry: entry.path });
    }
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
  it('writes every file, the manifest last, then removes what the new build lacks', async () => {
    const folder = new MemoryFolder({ 'manifest.json': manifestText('0.4.0'), 'old.js': 'x' });
    const files = new Map([
      ['manifest.json', strToU8(manifestText('0.4.1'))],
      ['new.js', strToU8('y')],
    ]);
    await applyInstall(folder, files, planInstall(files.keys(), await folder.list()));
    expect(folder.log).toEqual(['write new.js', 'write manifest.json', 'remove old.js']);
    expect(folder.files.get('manifest.json')).toBe(manifestText('0.4.1'));
  });

  it('finishes when a removal fails, since the new build is already complete', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const folder = new MemoryFolder({ 'manifest.json': manifestText('0.4.0'), 'old.js': 'x' });
    folder.failRemovals = true;
    const files = new Map([['manifest.json', strToU8(manifestText('0.4.1'))]]);
    await applyInstall(folder, files, planInstall(files.keys(), await folder.list()));
    expect(folder.files.get('manifest.json')).toBe(manifestText('0.4.1'));
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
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
      'popup-old.html': 'old',
      '.DS_Store': 'finder',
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
    expect([...folder.files.keys()].sort()).toEqual([
      '.DS_Store',
      'chunks/popup-new.js',
      'manifest.json',
    ]);
    expect(folder.log).toEqual([
      'write chunks/popup-new.js',
      'write manifest.json',
      'remove chunks/popup-old.js',
      'remove popup-old.html',
    ]);
  });

  const run = (folder: MemoryFolder) =>
    installLatest({
      folder,
      running: RUNNING,
      webBaseUrl: 'https://chatofy.example',
      onStage: () => {},
      fetchImpl: serving(releaseZip('0.4.1')),
    });

  it("refuses a folder that also holds the person's own files, writing and removing nothing", async () => {
    const folder = new MemoryFolder({
      'manifest.json': manifestText('0.4.0'),
      'chunks/popup-old.js': 'old',
      'Photos/a.jpg': 'a photo',
    });
    expect(await reason(() => run(folder))).toBe('foreign-files');
    expect(folder.log).toEqual([]);
    expect(folder.files.get('Photos/a.jpg')).toBe('a photo');
    expect(folder.files.get('manifest.json')).toBe(manifestText('0.4.0'));
  });

  it('retries a failed write once, and finishes when the retry succeeds', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const folder = installed();
    folder.failWritesOf = 'manifest.json';
    folder.failuresLeft = 1;
    expect(await run(folder)).toBe('0.4.1');
    expect(folder.files.get('manifest.json')).toBe(manifestText('0.4.1'));
    expect(folder.log.filter((line) => line.endsWith('manifest.json'))).toEqual([
      'fail manifest.json',
      'write manifest.json',
    ]);
    warn.mockRestore();
  });

  it('reports a write that fails twice, with the old manifest still in place', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const folder = installed();
    folder.failWritesOf = 'chunks/popup-new.js';
    expect(await reason(() => run(folder))).toBe('write');
    expect(folder.log).toEqual(['fail chunks/popup-new.js', 'fail chunks/popup-new.js']);
    expect(folder.files.get('manifest.json')).toBe(manifestText('0.4.0'));
    warn.mockRestore();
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
