import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { en, vi as viMessages } from '@chatofy/i18n';

/**
 * The account's interface language on this machine: read before a context
 * renders, followed while it is open, written only from what the API answered,
 * and gone with the session.
 */

const LOCALE_KEY = 'chatofy.locale';
const API = 'http://localhost:3000';

type Listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => void;

let stored: Record<string, unknown>;
let listeners: Set<Listener>;

function installChrome(local: Record<string, unknown> = {}, { readFails = false } = {}) {
  stored = { ...local };
  listeners = new Set();
  const emit = (changes: Record<string, chrome.storage.StorageChange>) => {
    for (const listener of listeners) listener(changes, 'local');
  };
  vi.stubGlobal('chrome', {
    storage: {
      local: {
        get: (key: string) =>
          readFails ? Promise.reject(new Error('gone')) : Promise.resolve({ [key]: stored[key] }),
        set: (values: Record<string, unknown>) => {
          const changes: Record<string, chrome.storage.StorageChange> = {};
          for (const [key, value] of Object.entries(values)) {
            changes[key] = { oldValue: stored[key], newValue: value };
            stored[key] = value;
          }
          emit(changes);
          return Promise.resolve();
        },
        remove: (keys: string | string[]) => {
          const changes: Record<string, chrome.storage.StorageChange> = {};
          for (const key of [keys].flat()) {
            if (!(key in stored)) continue;
            changes[key] = { oldValue: stored[key] };
            delete stored[key];
          }
          if (Object.keys(changes).length > 0) emit(changes);
          return Promise.resolve();
        },
      },
      onChanged: {
        addListener: (listener: Listener) => listeners.add(listener),
        removeListener: (listener: Listener) => listeners.delete(listener),
      },
    },
  });
}

function browserSpeaks(...languages: string[]) {
  vi.stubGlobal('navigator', { language: languages[0], languages });
}

const user = (locale: string) => ({
  status: 200,
  ok: true,
  json: () =>
    Promise.resolve({
      success: true,
      data: { id: 'u1', email: 'a@b.c', name: null, createdAt: '2026-01-01', locale },
    }),
});

/**
 * Fresh modules per test: `i18n.ts` holds the language in force in module state.
 * The namespace itself, never a spread, so `locale` is read live.
 */
async function load() {
  return { ...(await import('./stored-locale')), ...(await import('./account-locale')) };
}
const i18n = () => import('./i18n');

beforeEach(() => {
  vi.resetModules();
  browserSpeaks('en-US');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('loadLocale', () => {
  it("speaks the account's language over the browser's", async () => {
    installChrome({ [LOCALE_KEY]: 'vi' });
    const mod = await load();

    await expect(mod.loadLocale()).resolves.toBe('vi');
    const words = await i18n();
    expect(words.locale).toBe('vi');
    expect(words.intlLocale).toBe('vi');
    expect(words.t('extension.capture.start')).toBe(viMessages['extension.capture.start']);
  });

  it("speaks the browser's language with nothing stored, or nothing this build ships", async () => {
    browserSpeaks('zh-CN', 'en');
    installChrome();
    const first = await load();
    await expect(first.loadLocale()).resolves.toBe('zh');

    vi.resetModules();
    installChrome({ [LOCALE_KEY]: 'fr' });
    const second = await load();
    await expect(second.loadLocale()).resolves.toBe('zh');
  });

  it("speaks the browser's language when storage cannot be read", async () => {
    installChrome({ [LOCALE_KEY]: 'vi' }, { readFails: true });
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const mod = await load();

    await expect(mod.loadLocale()).resolves.toBe('en');
    expect((await i18n()).t('extension.capture.start')).toBe(en['extension.capture.start']);
  });

  it("answers the browser's language once sign-out has cleared the key", async () => {
    installChrome({ 'chatofy.accessToken': 'a-token', [LOCALE_KEY]: 'vi' });
    const mod = await load();
    await mod.loadLocale();
    const { clearTokens } = await import('./token-storage');

    await clearTokens();

    expect(stored[LOCALE_KEY]).toBeUndefined();
    await expect(mod.loadLocale()).resolves.toBe('en');
  });
});

describe('followLocale', () => {
  it('reports a change to another language, and nothing that confirms the current one', async () => {
    installChrome({ [LOCALE_KEY]: 'vi' });
    const mod = await load();
    await mod.loadLocale();
    const seen: string[] = [];
    mod.followLocale((next) => seen.push(next));

    await mod.cacheAccountLocale('vi');
    await mod.cacheAccountLocale('zh');
    // And back: a context that deferred the first change must hear this one.
    await mod.cacheAccountLocale('vi');

    expect(seen).toEqual(['zh', 'vi']);
  });

  it("reports nothing when a sign-out leaves the browser's language, already the account's", async () => {
    installChrome({ [LOCALE_KEY]: 'en' });
    const mod = await load();
    await mod.loadLocale();
    const listener = vi.fn();
    mod.followLocale(listener);

    await mod.cacheAccountLocale(undefined);

    expect(stored[LOCALE_KEY]).toBeUndefined();
    expect(listener).not.toHaveBeenCalled();
  });

  it("reports the browser's language when the key is removed", async () => {
    installChrome({ [LOCALE_KEY]: 'vi' });
    const mod = await load();
    await mod.loadLocale();
    const seen: string[] = [];
    mod.followLocale((next) => seen.push(next));

    await mod.cacheAccountLocale(undefined);

    expect(seen).toEqual(['en']);
  });

  it('stops after unsubscribing', async () => {
    installChrome();
    const mod = await load();
    const listener = vi.fn();
    mod.followLocale(listener)();

    await mod.cacheAccountLocale('vi');

    expect(listener).not.toHaveBeenCalled();
  });
});

describe('fetchAccountLocale', () => {
  it("reads /auth/me and keeps the account's language", async () => {
    installChrome({ 'chatofy.accessToken': 'a-token' });
    const fetchSpy = vi.fn((url: string) =>
      Promise.resolve(url.endsWith('/auth/refresh') ? { status: 503, ok: false } : user('zh')),
    );
    vi.stubGlobal('fetch', fetchSpy);
    const mod = await load();

    await expect(mod.fetchAccountLocale(API)).resolves.toBe('zh');
    expect(stored[LOCALE_KEY]).toBe('zh');
    const [url, init] = fetchSpy.mock.calls.at(-1) as unknown as [string, RequestInit];
    expect(url).toBe(`${API}/auth/me`);
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer a-token');
  });

  it('asks nothing, and keeps nothing, signed out', async () => {
    installChrome();
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const mod = await load();

    await expect(mod.fetchAccountLocale(API)).resolves.toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('leaves the cached language alone when the API cannot be reached', async () => {
    installChrome({ 'chatofy.accessToken': 'a-token', [LOCALE_KEY]: 'vi' });
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    const mod = await load();

    await expect(mod.fetchAccountLocale(API)).resolves.toBeNull();
    expect(stored[LOCALE_KEY]).toBe('vi');
  });
  it('does not undo a language chosen while its read was in flight', async () => {
    installChrome({ 'chatofy.accessToken': 'a-token', [LOCALE_KEY]: 'en' });
    let answerRead: ((value: unknown) => void) | undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        if (url.endsWith('/auth/refresh')) return Promise.resolve({ status: 503, ok: false });
        if (init?.method === 'PATCH') return Promise.resolve(user('zh'));
        return new Promise((resolve) => {
          answerRead = resolve;
        });
      }),
    );
    const mod = await load();

    const reading = mod.fetchAccountLocale(API);
    await vi.waitFor(() => expect(answerRead).toBeDefined());
    await expect(mod.saveAccountLocale(API, 'zh')).resolves.toBe(true);
    // The read was sent before the choice, so it still carries the old language.
    answerRead!(user('en'));
    await reading;

    expect(stored[LOCALE_KEY]).toBe('zh');
  });

  it('keeps a read when the last change is stamped in the future', async () => {
    // Written while the clock ran ahead, then corrected: honoured, the stamp
    // would drop every read until the clock caught up with it.
    installChrome({
      'chatofy.accessToken': 'a-token',
      [LOCALE_KEY]: 'en',
      'chatofy.localeChangedAt': Date.now() + 60 * 60_000,
    });
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) =>
        Promise.resolve(url.endsWith('/auth/refresh') ? { status: 503, ok: false } : user('zh')),
      ),
    );
    const mod = await load();

    await expect(mod.fetchAccountLocale(API)).resolves.toBe('zh');
    expect(stored[LOCALE_KEY]).toBe('zh');
  });
});

describe('saveAccountLocale', () => {
  const patches = (spy: ReturnType<typeof vi.fn>) =>
    spy.mock.calls
      .map((call) => call as [string, RequestInit])
      .filter(([url, init]) => url.endsWith('/auth/me') && init.method === 'PATCH');

  it('sends one PATCH with the language, then keeps it', async () => {
    installChrome({ 'chatofy.accessToken': 'a-token', [LOCALE_KEY]: 'en' });
    const fetchSpy = vi.fn((url: string) =>
      Promise.resolve(url.endsWith('/auth/refresh') ? { status: 503, ok: false } : user('zh')),
    );
    vi.stubGlobal('fetch', fetchSpy);
    const mod = await load();

    await expect(mod.saveAccountLocale(API, 'zh')).resolves.toBe(true);

    const sent = patches(fetchSpy);
    expect(sent).toHaveLength(1);
    expect(JSON.parse(sent[0]![1].body as string)).toEqual({ locale: 'zh' });
    expect(stored[LOCALE_KEY]).toBe('zh');
  });

  it('keeps the language it asked for when the 200 cannot be read', async () => {
    installChrome({ 'chatofy.accessToken': 'a-token' });
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) =>
        Promise.resolve(
          url.endsWith('/auth/refresh')
            ? { status: 503, ok: false }
            : { status: 200, ok: true, json: () => Promise.reject(new SyntaxError('html')) },
        ),
      ),
    );
    const mod = await load();

    await expect(mod.saveAccountLocale(API, 'vi')).resolves.toBe(true);
    expect(stored[LOCALE_KEY]).toBe('vi');
  });

  it('leaves the key unchanged when the API refuses', async () => {
    installChrome({ 'chatofy.accessToken': 'a-token', [LOCALE_KEY]: 'en' });
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) =>
        Promise.resolve(
          url.endsWith('/auth/refresh') ? { status: 503, ok: false } : { status: 400, ok: false },
        ),
      ),
    );
    const mod = await load();

    await expect(mod.saveAccountLocale(API, 'zh')).resolves.toBe(false);
    expect(stored[LOCALE_KEY]).toBe('en');
  });

  it('writes nothing signed out', async () => {
    installChrome();
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const mod = await load();

    await expect(mod.saveAccountLocale(API, 'vi')).resolves.toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(stored[LOCALE_KEY]).toBeUndefined();
  });
});
