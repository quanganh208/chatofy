import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The voice catalog read: never throws, keeps an answer for the context's
 * life, and forgets a failure so the next ask can succeed.
 */

const API = 'http://api.test';
const catalog = {
  voices: [
    { token: 'vi-1', label: 'Lan', gender: 'female' },
    { token: 'vi-2', label: 'Minh', gender: 'male' },
  ],
  speedAdjustable: false,
};

function installChrome(accessToken: string | null) {
  const stored: Record<string, unknown> = {};
  if (accessToken !== null) stored['chatofy.accessToken'] = accessToken;
  vi.stubGlobal('chrome', {
    storage: {
      local: {
        get: (key: string) => Promise.resolve(key in stored ? { [key]: stored[key] } : {}),
        set: () => Promise.resolve(),
        remove: () => Promise.resolve(),
      },
    },
  });
}

const json = (status: number, body: unknown) =>
  Promise.resolve({ status, ok: status >= 200 && status < 300, json: () => Promise.resolve(body) });

let voicesAnswer: () => Promise<unknown>;
const asked: string[] = [];

beforeEach(() => {
  vi.resetModules();
  asked.length = 0;
  voicesAnswer = () => json(200, { success: true, data: catalog });
  vi.stubGlobal('fetch', (url: string) => {
    const { pathname, search } = new URL(url);
    if (pathname === '/translate/voices') {
      asked.push(search);
      return voicesAnswer();
    }
    // The renewal: nothing usable, so the stored token is used as it is.
    return json(503, null);
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('listVoiceCatalog', () => {
  it('reads the catalog for the language and keeps it', async () => {
    installChrome('token');
    const { listVoiceCatalog } = await import('./voice-catalog');

    const first = await listVoiceCatalog(API, 'vi');
    const second = await listVoiceCatalog(API, 'vi');

    expect(first).toEqual({ status: 'ready', ...catalog });
    expect(second).toBe(first);
    expect(asked).toEqual(['?language=vi']);
  });

  it('leaves speedAdjustable absent when the API does not say', async () => {
    installChrome('token');
    voicesAnswer = () => json(200, { success: true, data: { voices: catalog.voices } });
    const { listVoiceCatalog } = await import('./voice-catalog');

    expect(await listVoiceCatalog(API, 'vi')).not.toHaveProperty('speedAdjustable');
  });

  it.each([
    ['a refusal', () => json(500, null)],
    ['a body that does not parse', () => json(200, { success: true, data: { voices: 'x' } })],
    ['a network failure', () => Promise.reject(new TypeError('offline'))],
  ])('reads %s as failed, and asks again next time', async (_name, answer) => {
    installChrome('token');
    voicesAnswer = answer;
    const { listVoiceCatalog } = await import('./voice-catalog');

    expect(await listVoiceCatalog(API, 'en')).toEqual({ status: 'failed', voices: [] });
    voicesAnswer = () => json(200, { success: true, data: catalog });
    expect((await listVoiceCatalog(API, 'en')).status).toBe('ready');
    expect(asked).toHaveLength(2);
  });

  it('fails without asking when signed out', async () => {
    installChrome(null);
    const { listVoiceCatalog } = await import('./voice-catalog');

    expect(await listVoiceCatalog(API, 'vi')).toEqual({ status: 'failed', voices: [] });
    expect(asked).toEqual([]);
  });
});
