import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  beginWebSignIn,
  challengeFor,
  completeWebSignIn,
  loadPendingWebSignIn,
  openWebSignIn,
  PENDING_WEB_SIGN_IN_KEY,
  PENDING_WEB_SIGN_IN_TTL_MS,
  resumeWebSignInUrl,
  webSignInCodeOf,
} from './web-sign-in';
import { webConnectableMatch } from './web-origin';

/**
 * The extension's half of signing in through the web app.
 *
 * What has to hold: only the web app's origin can hand over a code, the code is
 * spent with the verifier this browser kept, and the answer the web page gets
 * tells it which of its three screens to show.
 */

const API = 'http://localhost:3000';
const WEB = 'http://localhost:3001';
const ACCESS_KEY = 'chatofy.accessToken';
const REFRESH_KEY = 'chatofy.refreshToken';
const PREFERENCES_KEY = 'chatofy.preferences';
const LOCALE_KEY = 'chatofy.locale';
const CODE = 'c'.repeat(43);

let local: Record<string, unknown>;
let session: Record<string, unknown>;

function area(values: () => Record<string, unknown>) {
  return {
    get: (key: string) => {
      const store = values();
      return Promise.resolve(key in store ? { [key]: store[key] } : {});
    },
    set: (patch: Record<string, unknown>) => {
      Object.assign(values(), patch);
      return Promise.resolve();
    },
    remove: (keys: string | string[]) => {
      for (const key of [keys].flat()) delete values()[key];
      return Promise.resolve();
    },
  };
}

beforeEach(() => {
  local = {};
  session = {};
  vi.stubGlobal('chrome', {
    storage: { local: area(() => local), session: area(() => session) },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function answer(status: number, body?: unknown) {
  return { status, ok: status >= 200 && status < 300, json: () => Promise.resolve(body) };
}

const SESSION = {
  success: true,
  data: {
    user: { id: 'u1' },
    token: { accessToken: 'a.fresh.token', refreshToken: 'a-refresh-token', expiresAt: 'x' },
  },
};

const pendingNow = (verifier = 'v'.repeat(43)) => {
  session[PENDING_WEB_SIGN_IN_KEY] = { verifier, createdAt: Date.now() };
};

describe('beginWebSignIn', () => {
  it('stores a 43-character verifier and opens connect with its S256 challenge', async () => {
    const url = new URL(await beginWebSignIn(WEB));
    const pending = session[PENDING_WEB_SIGN_IN_KEY] as { verifier: string; createdAt: number };

    expect(pending.verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(url.origin + url.pathname).toBe(`${WEB}/extension/connect`);
    const challenge = url.searchParams.get('challenge')!;
    expect(challenge).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(challenge).toBe(await challengeFor(pending.verifier));
  });

  it('starts a different handshake every time', async () => {
    await beginWebSignIn(WEB);
    const first = (session[PENDING_WEB_SIGN_IN_KEY] as { verifier: string }).verifier;
    await beginWebSignIn(WEB);
    expect((session[PENDING_WEB_SIGN_IN_KEY] as { verifier: string }).verifier).not.toBe(first);
  });

  it('reopens the same challenge while the handshake is pending', async () => {
    const opened = await beginWebSignIn(WEB);
    await expect(resumeWebSignInUrl(WEB)).resolves.toBe(opened);
  });
});

describe('openWebSignIn', () => {
  it('starts a handshake and opens its page, the same for popup and overlay', async () => {
    const opened: string[] = [];
    await openWebSignIn(WEB, (url) => {
      opened.push(url);
      return Promise.resolve();
    });

    expect(opened).toHaveLength(1);
    expect(session[PENDING_WEB_SIGN_IN_KEY]).toBeDefined();
    await expect(resumeWebSignInUrl(WEB)).resolves.toBe(opened[0]);
  });

  it('reuses a handshake still pending instead of replacing its verifier', async () => {
    const first = await beginWebSignIn(WEB);
    const verifier = (session[PENDING_WEB_SIGN_IN_KEY] as { verifier: string }).verifier;
    const opened: string[] = [];

    await openWebSignIn(WEB, (url) => {
      opened.push(url);
      return Promise.resolve();
    });

    expect(opened).toEqual([first]);
    expect((session[PENDING_WEB_SIGN_IN_KEY] as { verifier: string }).verifier).toBe(verifier);
  });

  it('starts afresh when the pending handshake has aged out', async () => {
    await beginWebSignIn(WEB, Date.now() - PENDING_WEB_SIGN_IN_TTL_MS - 1);
    const stale = (session[PENDING_WEB_SIGN_IN_KEY] as { verifier: string }).verifier;

    await openWebSignIn(WEB, () => Promise.resolve());

    expect((session[PENDING_WEB_SIGN_IN_KEY] as { verifier: string }).verifier).not.toBe(stale);
  });

  it('rejects when the tab cannot be opened, so the caller can report it', async () => {
    await expect(openWebSignIn(WEB, () => Promise.reject(new Error('no window')))).rejects.toThrow(
      'no window',
    );
  });
});

describe('challengeFor', () => {
  it('matches the RFC 7636 test vector', async () => {
    await expect(challengeFor('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).resolves.toBe(
      'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
    );
  });
});

describe('loadPendingWebSignIn', () => {
  it('reads a handshake older than the TTL as none', async () => {
    session[PENDING_WEB_SIGN_IN_KEY] = { verifier: 'v', createdAt: 0 };
    await expect(loadPendingWebSignIn(PENDING_WEB_SIGN_IN_TTL_MS + 1)).resolves.toBeNull();
    await expect(loadPendingWebSignIn(PENDING_WEB_SIGN_IN_TTL_MS)).resolves.not.toBeNull();
  });

  it('reads a malformed value as none', async () => {
    session[PENDING_WEB_SIGN_IN_KEY] = { verifier: 42, createdAt: Date.now() };
    await expect(loadPendingWebSignIn()).resolves.toBeNull();
  });
});

describe('webSignInCodeOf', () => {
  const message = { type: 'chatofy:web-sign-in', code: CODE };
  const origin = new URL(WEB).origin;

  it('accepts the sign-in message from the web origin', () => {
    expect(webSignInCodeOf(message, { origin }, origin)).toBe(CODE);
  });

  it('ignores any other origin, including a lookalike', () => {
    expect(webSignInCodeOf(message, { origin: 'https://evil.example' }, origin)).toBeNull();
    expect(webSignInCodeOf(message, { origin: 'http://localhost:3002' }, origin)).toBeNull();
    expect(webSignInCodeOf(message, {}, origin)).toBeNull();
  });

  it('ignores anything not shaped like the message', () => {
    for (const bad of [
      null,
      'chatofy:web-sign-in',
      { type: 'chatofy:web-sign-in' },
      { type: 'chatofy:web-sign-in', code: '' },
      { type: 'chatofy:web-sign-in', code: 42 },
      { type: 'chatofy:web-sign-in', code: 'c'.repeat(42) },
      { type: 'chatofy:web-sign-in', code: `${'c'.repeat(42)}+` },
      { type: 'something-else', code: CODE },
    ]) {
      expect(webSignInCodeOf(bad, { origin }, origin)).toBeNull();
    }
  });
});

describe('completeWebSignIn', () => {
  it('trades the code and the stored verifier, keeps both tokens and clears the handshake', async () => {
    pendingNow('the-verifier');
    local[PREFERENCES_KEY] = { theme: 'dark' };
    local[LOCALE_KEY] = 'zh';
    const fetchSpy = vi.fn().mockResolvedValue(answer(200, SESSION));
    vi.stubGlobal('fetch', fetchSpy);

    await expect(completeWebSignIn(API, CODE)).resolves.toEqual({ ok: true });

    const [url, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${API}/auth/extension/token`);
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({
      code: CODE,
      codeVerifier: 'the-verifier',
    });
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(local[ACCESS_KEY]).toBe('a.fresh.token');
    expect(local[REFRESH_KEY]).toBe('a-refresh-token');
    // Another account's cached preferences and interface language do not carry over.
    expect(local[PREFERENCES_KEY]).toBeUndefined();
    expect(local[LOCALE_KEY]).toBeUndefined();
    expect(session[PENDING_WEB_SIGN_IN_KEY]).toBeUndefined();
  });

  it('says expired, and asks nothing, when no handshake is pending', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    await expect(completeWebSignIn(API, CODE)).resolves.toEqual({
      ok: false,
      reason: 'expired',
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('says expired when the handshake is older than the TTL', async () => {
    session[PENDING_WEB_SIGN_IN_KEY] = { verifier: 'v', createdAt: 0 };
    vi.stubGlobal('fetch', vi.fn());
    await expect(completeWebSignIn(API, CODE)).resolves.toEqual({
      ok: false,
      reason: 'expired',
    });
  });

  it('says expired on a 401, stores nothing and drops the spent handshake', async () => {
    pendingNow();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(answer(401)));
    await expect(completeWebSignIn(API, CODE)).resolves.toEqual({
      ok: false,
      reason: 'expired',
    });
    expect(local[ACCESS_KEY]).toBeUndefined();
    // The API burned the code with this verifier; nothing is left to finish.
    expect(session[PENDING_WEB_SIGN_IN_KEY]).toBeUndefined();
  });

  it('says failed when the API cannot be reached', async () => {
    pendingNow();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(completeWebSignIn(API, CODE)).resolves.toEqual({
      ok: false,
      reason: 'failed',
    });
    expect(session[PENDING_WEB_SIGN_IN_KEY]).toBeDefined();
  });

  it('says failed on a 5xx and on a 200 nothing can be read from', async () => {
    for (const res of [
      answer(400),
      answer(429),
      answer(503),
      answer(200, { success: true, data: {} }),
      answer(200),
    ]) {
      pendingNow();
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(res));
      await expect(completeWebSignIn(API, CODE)).resolves.toEqual({
        ok: false,
        reason: 'failed',
      });
    }
    expect(local[ACCESS_KEY]).toBeUndefined();
    expect(session[PENDING_WEB_SIGN_IN_KEY]).toBeDefined();
  });
});

describe('webConnectableMatch', () => {
  it("names the web app's exact origin, port included", () => {
    expect(webConnectableMatch('https://chatofy.example.dev/')).toBe(
      'https://chatofy.example.dev/*',
    );
    expect(webConnectableMatch('http://localhost:3001')).toBe('http://localhost:3001/*');
  });

  it('falls back to the development web app when the variable is unset or blank', () => {
    expect(webConnectableMatch(undefined)).toBe('http://localhost:3001/*');
    expect(webConnectableMatch('')).toBe('http://localhost:3001/*');
  });

  it('refuses a scheme a page could not have', () => {
    expect(() => webConnectableMatch('ftp://chatofy.example.dev')).toThrow(/http\(s\)/);
  });
});
