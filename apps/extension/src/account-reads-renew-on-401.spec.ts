import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTranslator, en } from '@chatofy/i18n';

/**
 * The account reads made with the stored access token — credits, AI Contexts,
 * the voice list, a voice sample and the account language — when the API
 * refuses a token this machine believes is unexpired.
 *
 * That happens with a clock behind the server's, and after a password change
 * elsewhere revokes the session. Each read renews once and retries, and only a
 * renewal the server refuses too reads as signed out.
 */

const API = 'http://api.test';
const TOKEN_KEY = 'chatofy.accessToken';
const REFRESH_KEY = 'chatofy.refreshToken';
const t = createTranslator(en);
const META = { requestId: 'r1', timestamp: '2026-11-29T00:00:00Z' };

let stored: Record<string, unknown>;

function installChrome() {
  stored = { [TOKEN_KEY]: tokenExpiringIn(10 * 60_000), [REFRESH_KEY]: 'refresh-1' };
  vi.stubGlobal('chrome', {
    storage: {
      local: {
        get: (key: string) => Promise.resolve(key in stored ? { [key]: stored[key] } : {}),
        set: (values: Record<string, unknown>) => {
          Object.assign(stored, values);
          return Promise.resolve();
        },
        remove: (keys: string | string[]) => {
          for (const key of [keys].flat()) delete stored[key];
          return Promise.resolve();
        },
      },
      onChanged: { addListener: () => undefined, removeListener: () => undefined },
    },
  });
}

/** JWT-shaped, so the expiry check reads it as having minutes left. */
function tokenExpiringIn(ms: number): string {
  const payload = btoa(JSON.stringify({ exp: Math.floor((Date.now() + ms) / 1000) }))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  return `header.${payload}.signature`;
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

/** What each route answers once the token is accepted. */
const OK_BODIES: Record<string, unknown> = {
  '/billing/me': {
    totalCredits: 10,
    planCredits: 10,
    topupCredits: 0,
    planResetsAt: '2026-12-01T00:00:00.000Z',
    plan: 'free',
    proSource: null,
    checkoutAllowed: false,
    rails: { polar: 'unavailable', sepay: 'unavailable' },
  },
  '/billing/usage': { entries: [], nextCursor: null },
  '/translation-contexts': { contexts: [] },
  '/translate/voices': { voices: [{ token: 'vi-1', label: 'Lan', gender: 'female' }] },
  '/translate/voices/preview': { audioBase64: 'UklGRg==', audioMimeType: 'audio/wav' },
  '/auth/me': {
    id: 'u1',
    email: 'a@example.test',
    name: null,
    locale: 'vi',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
};

/**
 * The API: refuses every token but `accepted`, and answers the refresh with
 * `refresh` (a renewal to `accepted`, or a refusal).
 */
function stubApi(refresh: 'renews' | 'refuses') {
  const fetchMock = vi.fn((input: string | URL | Request, init?: RequestInit) => {
    const request = new Request(input, init);
    const path = new URL(request.url).pathname;
    if (path === '/auth/refresh') {
      return Promise.resolve(
        refresh === 'refuses'
          ? json(401, { success: false })
          : json(200, {
              success: true,
              data: {
                accessToken: 'renewed.token',
                refreshToken: 'refresh-2',
                expiresAt: '2026-01-01T00:15:00.000Z',
              },
            }),
      );
    }
    if (request.headers.get('authorization') !== 'Bearer renewed.token') {
      return Promise.resolve(
        json(401, {
          success: false,
          error: { code: 'UNAUTHORIZED', message: 'Invalid or expired token' },
          meta: META,
        }),
      );
    }
    return Promise.resolve(
      json(200, {
        success: true,
        data: OK_BODIES[path],
        meta: META,
      }),
    );
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const refreshes = (fetchMock: ReturnType<typeof stubApi>) =>
  fetchMock.mock.calls.filter(([input]) => new Request(input).url.endsWith('/auth/refresh')).length;

beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal('navigator', { language: 'en-US', languages: ['en-US'] });
  installChrome();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Each read, and how its answer says "loaded" and "signed out". */
const reads = {
  credits: {
    run: async () => (await import('./credits')).loadCredits(API),
    loaded: (r: unknown) => expect(r).toMatchObject({ balance: { totalCredits: 10 } }),
    signedOut: (r: unknown) =>
      expect(r).toMatchObject({ balance: null, message: t('extension.credits.signInToSee') }),
  },
  contexts: {
    run: async () => (await import('./translation-contexts')).listTranslationContexts(API),
    loaded: (r: unknown) => expect(r).toEqual({ contexts: [] }),
    signedOut: (r: unknown) =>
      expect(r).toEqual({ contexts: [], message: t('extension.error.contextsSignIn') }),
  },
  voiceCatalog: {
    run: async () => (await import('./voice-catalog')).listVoiceCatalog(API, 'vi'),
    loaded: (r: unknown) => expect(r).toMatchObject({ status: 'ready' }),
    signedOut: (r: unknown) => expect(r).toMatchObject({ status: 'failed' }),
  },
  voicePreview: {
    run: async () =>
      (await import('./voice-preview')).fetchVoicePreview(API, {
        language: 'vi',
        gender: 'female',
      }),
    loaded: (r: unknown) => expect(r).toMatchObject({ ok: true }),
    signedOut: (r: unknown) => expect(r).toEqual({ ok: false, reason: 'failed' }),
  },
  accountLocale: {
    run: async () => (await import('./account-locale')).fetchAccountLocale(API),
    loaded: (r: unknown) => expect(r).toBe('vi'),
    signedOut: (r: unknown) => expect(r).toBeNull(),
  },
  saveAccountLocale: {
    run: async () => (await import('./account-locale')).saveAccountLocale(API, 'vi'),
    loaded: (r: unknown) => expect(r).toBe(true),
    signedOut: (r: unknown) => expect(r).toBe(false),
  },
} as const;

describe.each(Object.entries(reads))('%s on a refused, unexpired token', (_name, read) => {
  it('renews once and retries', async () => {
    const fetchMock = stubApi('renews');
    read.loaded(await read.run());
    expect(refreshes(fetchMock)).toBe(1);
    expect(stored[TOKEN_KEY]).toBe('renewed.token');
  });

  it('reads as signed out when the renewal is refused too', async () => {
    const fetchMock = stubApi('refuses');
    read.signedOut(await read.run());
    expect(refreshes(fetchMock)).toBe(1);
    expect(stored[TOKEN_KEY]).toBeUndefined();
  });
});
