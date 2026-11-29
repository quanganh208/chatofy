import { strToU8, zipSync, type Zippable } from 'fflate';
import { describe, expect, it } from 'vitest';
import {
  MAX_ENTRIES,
  UpdateFailure,
  releaseRelativePath,
  unpackUpdate,
  type UpdateFailureReason,
} from './update-package';

const KEY = 'MIIBIjANBgkq-this-extension';
const RUNNING = { key: KEY, version: '0.4.0' };

const manifest = (fields: Record<string, unknown>) => strToU8(JSON.stringify(fields));

/** A release zip the way the workflow packs it: one `chatofy-extension/` folder. */
function release(files: Record<string, Uint8Array>, folder = 'chatofy-extension/'): Uint8Array {
  const tree: Zippable = {};
  for (const [path, bytes] of Object.entries(files)) tree[folder + path] = bytes;
  return zipSync(tree);
}

const build = (version = '0.4.1', key = KEY) => ({
  'manifest.json': manifest({ manifest_version: 3, key, version }),
  'background.js': strToU8('// worker'),
  'chunks/popup-abc.js': strToU8('// popup'),
});

function failure(run: () => unknown): UpdateFailureReason {
  try {
    run();
  } catch (error) {
    if (error instanceof UpdateFailure) return error.reason;
    throw error;
  }
  throw new Error('expected an UpdateFailure');
}

describe('releaseRelativePath', () => {
  it('strips the release folder', () => {
    expect(releaseRelativePath('chatofy-extension/manifest.json')).toBe('manifest.json');
    expect(releaseRelativePath('chatofy-extension/a/b.js')).toBe('a/b.js');
  });

  it.each([
    'manifest.json',
    'other/manifest.json',
    'chatofy-extension/',
    'chatofy-extension/../evil.js',
    'chatofy-extension/a/../../evil.js',
    'chatofy-extension/./a.js',
    'chatofy-extension//a.js',
    'chatofy-extension/a\\..\\evil.js',
    'chatofy-extension/C:/evil.js',
  ])('refuses %s', (name) => {
    expect(releaseRelativePath(name)).toBeNull();
  });
});

describe('unpackUpdate', () => {
  it('returns every file under the release folder, and the new version', () => {
    const update = unpackUpdate(release(build()), RUNNING);
    expect(update.version).toBe('0.4.1');
    expect([...update.files.keys()].sort()).toEqual([
      'background.js',
      'chunks/popup-abc.js',
      'manifest.json',
    ]);
    expect(new TextDecoder().decode(update.files.get('background.js'))).toBe('// worker');
  });

  it('skips directory entries, which `zip -r` writes for every folder', () => {
    const files = build();
    // Nested objects make fflate write `chatofy-extension/` and `…/chunks/` entries,
    // and an empty one a folder with nothing in it.
    const zip = zipSync({
      'chatofy-extension': {
        'manifest.json': files['manifest.json'],
        'background.js': files['background.js'],
        chunks: { 'popup-abc.js': files['chunks/popup-abc.js'] },
        empty: {},
      },
    });
    expect([...unpackUpdate(zip, RUNNING).files.keys()].sort()).toEqual([
      'background.js',
      'chunks/popup-abc.js',
      'manifest.json',
    ]);
  });

  it('refuses an archive without the release folder, as the old per-version zips were', () => {
    expect(failure(() => unpackUpdate(release(build(), ''), RUNNING))).toBe('bad-package');
  });

  it('refuses a release folder under another name', () => {
    expect(failure(() => unpackUpdate(release(build(), 'chatofy-extension-0.4.1/'), RUNNING))).toBe(
      'bad-package',
    );
  });

  it('refuses an entry that climbs out of the folder', () => {
    const zip = zipSync({
      ...Object.fromEntries(Object.entries(build()).map(([p, b]) => [`chatofy-extension/${p}`, b])),
      'chatofy-extension/../escape.js': strToU8('x'),
    });
    expect(failure(() => unpackUpdate(zip, RUNNING))).toBe('bad-package');
  });

  it('refuses bytes that are not a zip', () => {
    expect(failure(() => unpackUpdate(strToU8('<html>not found</html>'), RUNNING))).toBe(
      'bad-package',
    );
  });

  it('refuses a release with no manifest, or one without key and version', () => {
    const { ['manifest.json']: _omitted, ...rest } = build();
    expect(failure(() => unpackUpdate(release(rest), RUNNING))).toBe('bad-package');
    expect(
      failure(() => unpackUpdate(release({ ...rest, 'manifest.json': strToU8('{') }), RUNNING)),
    ).toBe('bad-package');
  });

  it('refuses a build of another extension: a different key is a different id', () => {
    expect(failure(() => unpackUpdate(release(build('0.4.1', 'another-key')), RUNNING))).toBe(
      'bad-package',
    );
  });

  it.each(['0.4.0', '0.3.9', '0.4.1-beta'])('refuses %s over 0.4.0 as not newer', (version) => {
    expect(failure(() => unpackUpdate(release(build(version)), RUNNING))).toBe('not-newer');
  });

  it('refuses an archive with more entries than a release could have', () => {
    const files: Record<string, Uint8Array> = { ...build() };
    for (let index = 0; index <= MAX_ENTRIES; index += 1) files[`f/${index}.js`] = strToU8('');
    expect(failure(() => unpackUpdate(release(files), RUNNING))).toBe('bad-package');
  });

  it('refuses an archive that inflates past the bound', () => {
    // 65 MB of zeros compresses to a few kilobytes.
    const bomb = { ...build(), 'big.bin': new Uint8Array(65 * 1024 * 1024) };
    expect(failure(() => unpackUpdate(release(bomb), RUNNING))).toBe('bad-package');
  });
});
