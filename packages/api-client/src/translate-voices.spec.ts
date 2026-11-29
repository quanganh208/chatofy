import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApiClient } from './api-client.js';
import { ApiClientError, ContractError } from './errors.js';
import { previewVoice } from './translate-voices.js';

const META = { requestId: 'r1', timestamp: '2026-11-29T00:00:00Z' };

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
  } as unknown as Response;
}

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

describe('previewVoice', () => {
  it('posts the request through the bound client and returns the sample audio', async () => {
    const fetch = vi.fn().mockResolvedValue(
      jsonResponse({
        success: true,
        data: { audioBase64: 'UklGRg==', audioMimeType: 'audio/wav' },
        meta: META,
      }),
    );
    globalThis.fetch = fetch;
    const client = createApiClient({
      baseUrl: 'http://api',
      getHeaders: () => ({ authorization: 'Bearer t' }),
    });

    await expect(
      previewVoice(client, { language: 'vi', voice: 'p225', gender: 'female', speed: 1.25 }),
    ).resolves.toEqual({ audioBase64: 'UklGRg==', audioMimeType: 'audio/wav' });

    const [url, init] = fetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://api/translate/voices/preview');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({
      language: 'vi',
      voice: 'p225',
      gender: 'female',
      speed: 1.25,
    });
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer t');
  });

  it('surfaces a language the backend cannot speak as a 503 ApiClientError', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      jsonResponse(
        {
          success: false,
          error: {
            code: 'SERVICE_UNAVAILABLE',
            message: 'This server cannot speak zh right now',
          },
          meta: META,
        },
        503,
      ),
    );
    const client = createApiClient({ baseUrl: 'http://api' });

    const err = await previewVoice(client, { language: 'zh', gender: 'male' }).catch(
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(ApiClientError);
    expect((err as ApiClientError).status).toBe(503);
  });

  it('rejects a success body without audio as a contract drift', async () => {
    globalThis.fetch = vi
      .fn()
      .mockResolvedValue(jsonResponse({ success: true, data: { audioBase64: '' }, meta: META }));
    const client = createApiClient({ baseUrl: 'http://api' });

    await expect(previewVoice(client, { language: 'en', gender: 'female' })).rejects.toBeInstanceOf(
      ContractError,
    );
  });
});
