import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  RELEASE_NOTES_MAX_CHARS,
  UPDATE_CHECK_KEY,
  UPDATE_CHECK_NOTHING_NEWER_TTL_MS,
  UPDATE_CHECK_TTL_MS,
  checkForUpdate,
  compareVersions,
  isNewerVersion,
} from './update-check';

describe('compareVersions', () => {
  it('orders plain MAJOR.MINOR.PATCH numerically, part by part', () => {
    expect(compareVersions('0.2.0', '0.2.0')).toBe(0);
    expect(compareVersions('0.1.9', '0.2.0')).toBe(-1);
    expect(compareVersions('0.3.0', '0.2.9')).toBe(1);
    // Numeric, not lexical: 10 is after 9.
    expect(compareVersions('0.10.0', '0.9.0')).toBe(1);
    expect(compareVersions('1.0.0', '0.99.99')).toBe(1);
  });

  it('refuses anything that is not a plain version', () => {
    for (const bad of ['0.3.0-beta.1', '0.3', '0.3.0.1', 'v0.3.0', '', 'latest', '01.2.3']) {
      expect(compareVersions(bad, '0.2.0'), bad).toBeNull();
      expect(compareVersions('0.2.0', bad), bad).toBeNull();
    }
  });
});

describe('isNewerVersion', () => {
  it('is true only for a strictly newer release', () => {
    expect(isNewerVersion('0.3.0', '0.2.0')).toBe(true);
    expect(isNewerVersion('0.2.0', '0.2.0')).toBe(false);
    expect(isNewerVersion('0.1.0', '0.2.0')).toBe(false);
  });

  it('never offers a prerelease or garbage', () => {
    // A manifest version cannot carry a prerelease tag, so the extension could
    // never report having installed one; offering it would nag forever.
    expect(isNewerVersion('0.3.0-beta', '0.2.0')).toBe(false);
    expect(isNewerVersion('nonsense', '0.2.0')).toBe(false);
  });
});

describe('checkForUpdate', () => {
  const NOW = Date.parse('2026-11-28T12:00:00Z');
  const WEB = 'https://chatofy.example';
  const RELEASE = {
    version: '0.3.0',
    publishedAt: '2026-11-27T00:00:00Z',
    downloadUrl:
      'https://github.com/o/r/releases/download/extension-v0.3.0/chatofy-extension-0.3.0.zip',
    releaseUrl: 'https://github.com/o/r/releases/tag/extension-v0.3.0',
    size: 123456,
  };

  let store: Record<string, unknown>;
  /** The stubbed `chrome.storage.local`, so a case can make it fail. */
  let local: { get: (key: string) => Promise<unknown>; set: (values: object) => Promise<void> };
  let fetchMock: ReturnType<typeof vi.fn>;

  const answer = (status: number, body: unknown) =>
    fetchMock.mockResolvedValue({
      ok: status >= 200 && status < 300,
      status,
      json: () => Promise.resolve(body),
    });

  const check = (installedVersion = '0.2.0', now = NOW) =>
    checkForUpdate({ webBaseUrl: WEB, installedVersion, now });

  beforeEach(() => {
    store = {};
    local = {
      get: (key: string) => Promise.resolve({ [key]: store[key] }),
      set: (values: object) => {
        Object.assign(store, values);
        return Promise.resolve();
      },
    };
    (globalThis as Record<string, unknown>).chrome = { storage: { local } };
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('offers a newer release, read from the web app', async () => {
    answer(200, RELEASE);
    expect(await check()).toEqual({ version: '0.3.0', downloadUrl: RELEASE.downloadUrl });
    expect(fetchMock).toHaveBeenCalledWith(`${WEB}/extension/latest.json`, expect.anything());
  });

  it('carries the release notes when the answer has them, trimmed', async () => {
    answer(200, { ...RELEASE, notes: '  - Faster start\n' });
    expect(await check()).toEqual({
      version: '0.3.0',
      downloadUrl: RELEASE.downloadUrl,
      notes: '- Faster start',
    });
  });

  it('still offers the release when the notes are empty or not a string', async () => {
    for (const notes of ['', '   ', 42, null, { text: 'x' }, ['a']]) {
      store = {};
      answer(200, { ...RELEASE, notes });
      expect(await check(), JSON.stringify(notes)).toEqual({
        version: '0.3.0',
        downloadUrl: RELEASE.downloadUrl,
      });
    }
  });

  it('caps oversized notes at the shared limit, with an ellipsis', async () => {
    answer(200, { ...RELEASE, notes: 'x'.repeat(RELEASE_NOTES_MAX_CHARS * 3) });
    const notes = (await check())!.notes!;
    expect([...notes]).toHaveLength(RELEASE_NOTES_MAX_CHARS);
    expect(notes.endsWith('…')).toBe(true);
  });

  it('reads an answer cached before notes existed', async () => {
    store[UPDATE_CHECK_KEY] = {
      checkedAt: NOW,
      latest: { version: '0.3.0', downloadUrl: RELEASE.downloadUrl },
    };
    expect(await check()).toEqual({ version: '0.3.0', downloadUrl: RELEASE.downloadUrl });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('offers nothing when the installed version is current or newer', async () => {
    answer(200, RELEASE);
    expect(await check('0.3.0')).toBeNull();
    expect(await check('0.4.0')).toBeNull();
  });

  it('keeps an answer naming a newer release for a day, then asks again', async () => {
    answer(200, RELEASE);
    await check();
    expect(store[UPDATE_CHECK_KEY]).toMatchObject({ checkedAt: NOW });

    expect(await check('0.2.0', NOW + UPDATE_CHECK_TTL_MS - 1)).not.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await check('0.2.0', NOW + UPDATE_CHECK_TTL_MS);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('keeps a newer release past the hour that an answer with nothing newer gets', async () => {
    answer(200, RELEASE);
    await check();

    expect(await check('0.2.0', NOW + UPDATE_CHECK_NOTHING_NEWER_TTL_MS + 1)).not.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('asks again after an hour when the cached answer had nothing newer', async () => {
    // Already on 0.3.0: the cached release is not newer, so a 0.3.1 published
    // since must be found within the hour rather than the day.
    answer(200, RELEASE);
    expect(await check('0.3.0')).toBeNull();

    expect(await check('0.3.0', NOW + UPDATE_CHECK_NOTHING_NEWER_TTL_MS - 1)).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    answer(200, {
      ...RELEASE,
      version: '0.3.1',
      downloadUrl: RELEASE.downloadUrl.replaceAll('0.3.0', '0.3.1'),
    });
    expect(await check('0.3.0', NOW + UPDATE_CHECK_NOTHING_NEWER_TTL_MS)).toMatchObject({
      version: '0.3.1',
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('asks again after an hour when the cached answer was "no release"', async () => {
    answer(404, { version: null });
    await check();

    await check('0.2.0', NOW + UPDATE_CHECK_NOTHING_NEWER_TTL_MS);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('drops the notice once the new version is installed, without waiting for the cache', async () => {
    answer(200, RELEASE);
    expect(await check('0.2.0')).not.toBeNull();
    expect(await check('0.3.0', NOW + 1000)).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('treats a 404 "no release" as an answer, and caches it', async () => {
    answer(404, { version: null });
    expect(await check()).toBeNull();
    expect(store[UPDATE_CHECK_KEY]).toEqual({ checkedAt: NOW, latest: null });
    await check('0.2.0', NOW + 1000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('says nothing and caches nothing when the request fails', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    expect(await check()).toBeNull();
    expect(store[UPDATE_CHECK_KEY]).toBeUndefined();
  });

  it('says nothing and caches nothing on a server error', async () => {
    answer(500, RELEASE);
    expect(await check()).toBeNull();
    expect(store[UPDATE_CHECK_KEY]).toBeUndefined();
  });

  it('says nothing for a body that is not a release', async () => {
    for (const body of [
      null,
      'nope',
      {},
      { version: 3 },
      { version: '0.3.0' },
      { version: '0.3.0', downloadUrl: 'javascript:alert(1)' },
    ]) {
      answer(200, body);
      expect(await check(), JSON.stringify(body)).toBeNull();
    }
    expect(store[UPDATE_CHECK_KEY]).toBeUndefined();
  });

  it('says nothing when the body is not JSON', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.reject(new SyntaxError('Unexpected token <')),
    });
    expect(await check()).toBeNull();
  });

  it('ignores a release whose version does not parse', async () => {
    answer(200, { ...RELEASE, version: '0.3.0-beta.1' });
    expect(await check()).toBeNull();
  });

  it('still answers when storage fails', async () => {
    local.get = () => Promise.reject(new Error('storage gone'));
    local.set = () => Promise.reject(new Error('storage gone'));
    answer(200, RELEASE);
    expect(await check()).toEqual({ version: '0.3.0', downloadUrl: RELEASE.downloadUrl });
  });
});
