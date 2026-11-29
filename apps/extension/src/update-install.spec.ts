import { strToU8, zipSync, type Zippable } from 'fflate';
import { describe, expect, it, vi } from 'vitest';
import { INVENTORY_PATH, parseInventory, serializeInventory } from './build-inventory';
import {
  applyInstall,
  planInstall,
  readInventory,
  verifyExtensionFolder,
  type FolderEntry,
  type UpdateFolder,
} from './update-install-plan';
import { UpdateFailure, type UpdateFailureReason } from './update-package';
import { installLatest, oneAtATime } from './update-run';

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
  /** Like `removeEntry` without `recursive`: a directory with anything in it is refused. */
  remove(entry: FolderEntry) {
    if (this.failRemovals) return Promise.reject(new Error('in use'));
    if (entry.kind === 'directory') {
      const prefix = `${entry.path}/`;
      const inside = [...this.files.keys(), ...this.dirs].some((path) => path.startsWith(prefix));
      if (inside) return Promise.reject(new Error(`${entry.path} is not empty`));
      this.dirs.delete(entry.path);
    } else {
      this.files.delete(entry.path);
    }
    this.log.push(`remove ${entry.path}`);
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

const file = (path: string): FolderEntry => ({ path, kind: 'file' });
const directory = (path: string): FolderEntry => ({ path, kind: 'directory' });

describe('build inventory', () => {
  it('round-trips a sorted list without itself', () => {
    const text = serializeInventory(['b.js', INVENTORY_PATH, 'a/c.js', 'b.js']);
    expect(parseInventory(text)).toEqual(['a/c.js', 'b.js']);
  });

  it.each([
    ['not JSON', 'nope'],
    ['not a list', '{"files":[]}'],
    ['a climbing path', '["../x.js"]'],
    ['an absolute path', '["/etc/x"]'],
    ['a backslash', '["a\\\\b.js"]'],
    ['an empty segment', '["a//b.js"]'],
    ['a non-string', '["a.js", 1]'],
  ])('refuses %s whole', (_label, text) => {
    expect(parseInventory(text)).toBeNull();
  });
});

describe('planInstall', () => {
  const existing: FolderEntry[] = [
    file('manifest.json'),
    file('background.js'),
    directory('chunks'),
    file('chunks/popup-old.js'),
    file('chunks/shared.js'),
    directory('worklets'),
    directory('worklets/deep'),
    file('worklets/deep/old.js'),
  ];
  const oldInventory = [
    'background.js',
    'chunks/popup-old.js',
    'chunks/shared.js',
    'manifest.json',
    'worklets/deep/old.js',
  ];

  it('writes every new file, then the manifest, then the inventory', () => {
    const plan = planInstall(
      [INVENTORY_PATH, 'manifest.json', 'chunks/shared.js', 'background.js'],
      oldInventory,
      existing,
    );
    expect(plan.writes).toEqual([
      'background.js',
      'chunks/shared.js',
      'manifest.json',
      INVENTORY_PATH,
    ]);
  });

  it('removes listed files the new build lacks, then the build directories that emptied, deepest first', () => {
    const plan = planInstall(['manifest.json', 'chunks/shared.js'], oldInventory, existing);
    expect(plan.removals).toEqual([
      file('background.js'),
      file('chunks/popup-old.js'),
      file('worklets/deep/old.js'),
      directory('worklets/deep'),
      directory('worklets'),
    ]);
  });

  it('never removes what the old inventory does not list, whatever its name or place', () => {
    const plan = planInstall(
      ['manifest.json'],
      ['manifest.json', 'fonts/inter.woff2', 'assets/popup.css'],
      [
        file('manifest.json'),
        file('report.html'),
        file('manifest.json.crswap'),
        directory('fonts'),
        file('fonts/inter.woff2'),
        file('fonts/MyFont.otf'),
        directory('assets'),
        file('assets/popup.css'),
        directory('assets/mine'),
        file('assets/mine/notes.txt'),
        directory('Photos'),
        file('Photos/a.jpg'),
      ],
    );
    // The build's own files go; `fonts` and `assets` stay, because they still hold
    // the person's files.
    expect(plan.removals).toEqual([file('assets/popup.css'), file('fonts/inter.woff2')]);
  });

  it('keeps a directory the new build still uses, even if everything in it changed', () => {
    const plan = planInstall(
      ['manifest.json', 'chunks/new.js'],
      ['manifest.json', 'chunks/old.js'],
      [file('manifest.json'), directory('chunks'), file('chunks/old.js')],
    );
    expect(plan.removals).toEqual([file('chunks/old.js')]);
  });

  it('removes nothing when the folder has no inventory', () => {
    expect(planInstall(['manifest.json'], null, existing).removals).toEqual([]);
  });

  it('never removes a file the new build has, in any case', () => {
    const plan = planInstall(
      ['manifest.json', 'chunks/shared.js'],
      ['manifest.json', 'Chunks/Shared.JS'],
      [file('manifest.json'), directory('Chunks'), file('Chunks/Shared.JS')],
    );
    expect(plan.removals).toEqual([]);
  });

  it('removes only the exact spelling the old inventory lists', () => {
    const plan = planInstall(
      ['manifest.json'],
      ['manifest.json', 'old.js', 'stale/x.js'],
      [
        file('manifest.json'),
        file('old.js'),
        file('OLD.js'),
        directory('Stale'),
        file('Stale/x.js'),
      ],
    );
    // `OLD.js` and `Stale/` are the person's on a case-sensitive disk.
    expect(plan.removals).toEqual([file('old.js')]);
  });

  it('refuses a folder where a new file would replace a directory, or the reverse', () => {
    expect(() => planInstall(['manifest.json', 'chunks'], oldInventory, existing)).toThrow(
      UpdateFailure,
    );
    expect(() =>
      planInstall(['manifest.json', 'background.js/x.js'], oldInventory, existing),
    ).toThrow(UpdateFailure);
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

describe('readInventory', () => {
  it('reads the list, and treats a missing or unreadable one as none', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const listed = new MemoryFolder({ [INVENTORY_PATH]: serializeInventory(['a.js']) });
    expect(await readInventory(listed)).toEqual(['a.js']);
    expect(await readInventory(new MemoryFolder({}))).toBeNull();
    expect(await readInventory(new MemoryFolder({ [INVENTORY_PATH]: '["../x"]' }))).toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});

describe('applyInstall', () => {
  it('writes every file, the manifest last, then removes what the new build lacks', async () => {
    const folder = new MemoryFolder({ 'manifest.json': manifestText('0.4.0'), 'old.js': 'x' });
    const files = new Map([
      ['manifest.json', strToU8(manifestText('0.4.1'))],
      ['new.js', strToU8('y')],
    ]);
    const plan = planInstall(files.keys(), ['manifest.json', 'old.js'], await folder.list());
    await applyInstall(folder, files, plan);
    expect(folder.log).toEqual(['write new.js', 'write manifest.json', 'remove old.js']);
    expect(folder.files.get('manifest.json')).toBe(manifestText('0.4.1'));
  });

  it('finishes when a removal fails, since the new build is already complete', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const folder = new MemoryFolder({ 'manifest.json': manifestText('0.4.0'), 'old.js': 'x' });
    folder.failRemovals = true;
    const files = new Map([['manifest.json', strToU8(manifestText('0.4.1'))]]);
    const plan = planInstall(files.keys(), ['manifest.json', 'old.js'], await folder.list());
    await applyInstall(folder, files, plan);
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
    const plan = planInstall(files.keys(), ['manifest.json', 'old.js'], await folder.list());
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
      [`chatofy-extension/${INVENTORY_PATH}`]: strToU8(
        serializeInventory(['manifest.json', 'chunks/popup-new.js']),
      ),
    };
    return zipSync(tree);
  }
  const serving = (body: Uint8Array | null, status = 200) =>
    vi.fn<typeof fetch>(() =>
      Promise.resolve(new Response(body ? new Blob([new Uint8Array(body)]) : null, { status })),
    );
  /** A 0.4.0 install whose folder the person shares with their own files. */
  const installed = () =>
    new MemoryFolder({
      'manifest.json': manifestText('0.4.0'),
      'chunks/popup-old.js': 'old',
      'popup-old.html': 'old',
      'fonts/inter.woff2': 'old',
      [INVENTORY_PATH]: serializeInventory([
        'manifest.json',
        'chunks/popup-old.js',
        'popup-old.html',
        'fonts/inter.woff2',
      ]),
      'report.html': 'mine',
      'fonts/MyFont.otf': 'mine',
      'assets/notes.txt': 'mine',
      'Photos/a.jpg': 'mine',
      'manifest.json.crswap': 'left by Chrome',
    });
  const run = (folder: MemoryFolder, fetchImpl = serving(releaseZip('0.4.1'))) =>
    installLatest({
      folder,
      running: RUNNING,
      webBaseUrl: 'https://chatofy.example',
      onStage: () => {},
      fetchImpl,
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
    expect(folder.log).toEqual([
      'write chunks/popup-new.js',
      'write manifest.json',
      `write ${INVENTORY_PATH}`,
      'remove chunks/popup-old.js',
      'remove fonts/inter.woff2',
      'remove popup-old.html',
    ]);
  });

  it('leaves every file the running build did not list where it was', async () => {
    const folder = installed();
    await run(folder);
    expect([...folder.files.keys()].sort()).toEqual([
      'Photos/a.jpg',
      'assets/notes.txt',
      INVENTORY_PATH,
      'chunks/popup-new.js',
      'fonts/MyFont.otf',
      'manifest.json',
      'manifest.json.crswap',
      'report.html',
    ]);
    // `fonts` still holds the person's font, so it stays.
    expect(folder.dirs.has('fonts')).toBe(true);
  });

  it('removes a build directory once nothing is left in it', async () => {
    const folder = new MemoryFolder({
      'manifest.json': manifestText('0.4.0'),
      'worklets/old.js': 'old',
      [INVENTORY_PATH]: serializeInventory(['manifest.json', 'worklets/old.js']),
    });
    await run(folder);
    expect(folder.dirs.has('worklets')).toBe(false);
    expect(folder.log).toContain('remove worklets');
  });

  it('updates a folder with no inventory and removes nothing', async () => {
    const folder = new MemoryFolder({
      'manifest.json': manifestText('0.4.0'),
      'chunks/popup-old.js': 'old',
    });
    expect(await run(folder)).toBe('0.4.1');
    expect(folder.log.filter((line) => line.startsWith('remove'))).toEqual([]);
    expect(folder.files.get('chunks/popup-old.js')).toBe('old');
  });

  it('retries a failed write once, and still removes the old build’s files', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const folder = installed();
    folder.failWritesOf = 'chunks/popup-new.js';
    folder.failuresLeft = 1;
    expect(await run(folder)).toBe('0.4.1');
    expect(folder.files.get('manifest.json')).toBe(manifestText('0.4.1'));
    expect(folder.files.has('chunks/popup-old.js')).toBe(false);
    expect(folder.log[0]).toBe('fail chunks/popup-new.js');
    warn.mockRestore();
  });

  it('finishes when only the new inventory cannot be written', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const folder = installed();
    folder.failWritesOf = INVENTORY_PATH;
    expect(await run(folder)).toBe('0.4.1');
    expect(folder.files.get('manifest.json')).toBe(manifestText('0.4.1'));
    // Removals still ran, by the old list.
    expect(folder.files.has('chunks/popup-old.js')).toBe(false);
    expect(warn).toHaveBeenCalled();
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
    expect(await reason(() => run(folder, fetchImpl))).toBe(expected);
    expect(folder.log).toEqual([]);
  });
});

describe('oneAtATime', () => {
  it('drops a second click while the first install is still running', async () => {
    let finish: () => void = () => {};
    const install = vi.fn(
      (_chooseNew: boolean) => new Promise<void>((resolve) => (finish = resolve)),
    );
    const update = oneAtATime(install);
    const first = update(false);
    const second = update(false);
    expect(install).toHaveBeenCalledTimes(1);
    finish();
    await Promise.all([first, second]);
    // Free again once it is done.
    void update(true);
    expect(install).toHaveBeenCalledTimes(2);
    finish();
  });
});
