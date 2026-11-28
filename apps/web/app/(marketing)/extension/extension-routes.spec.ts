import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * `/extension/latest.json`, `/extension/download` and `/extension/latest.zip` against a
 * stubbed GitHub.
 *
 * The JSON and the zip are read cross-origin by the extension, so their CORS header is
 * part of the contract: without it the extension sees a network error, not a version. The
 * redirect must never strand a visitor — no build, or no GitHub, sends them to the page.
 */
vi.mock('@/config/server-env', () => ({ serverEnv: { WEB_BASE_URL: 'https://chatofy.example' } }));

import * as latest from './latest.json/route';
import * as download from './download/route';
import * as latestZip from './latest.zip/route';
import { resetExtensionReleaseMemo } from '@/lib/extension-release';

const ASSET =
  'https://github.com/quanganh208/chatofy/releases/download/extension-v0.2.0/chatofy-extension-0.2.0.zip';

const RELEASE = {
  tag_name: 'extension-v0.2.0',
  draft: false,
  prerelease: false,
  html_url: 'https://github.com/quanganh208/chatofy/releases/tag/extension-v0.2.0',
  published_at: '2026-11-28T12:00:00Z',
  assets: [{ name: 'chatofy-extension-0.2.0.zip', size: 812_345, browser_download_url: ASSET }],
};

function githubAnswers(body: unknown, status = 200) {
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>(() => Promise.resolve(Response.json(body, { status }))),
  );
}

afterEach(() => {
  resetExtensionReleaseMemo();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('/extension/latest.json', () => {
  it('describes the newest build, pointing the download at this site', async () => {
    githubAnswers([RELEASE]);
    const response = await latest.GET();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      version: '0.2.0',
      publishedAt: '2026-11-28T12:00:00Z',
      downloadUrl: 'https://chatofy.example/extension/download',
      releaseUrl: RELEASE.html_url,
      size: 812_345,
    });
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
    expect(response.headers.get('cache-control')).toBe('public, max-age=600');
  });

  it('answers 404 with a null version before the first build', async () => {
    githubAnswers([]);
    const response = await latest.GET();
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ version: null });
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
    expect(response.headers.get('cache-control')).toBe('public, max-age=600');
  });

  it('answers 502 with a null version when GitHub fails, cached briefly', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    githubAnswers({ message: 'Server Error' }, 500);
    const response = await latest.GET();
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ version: null });
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
    expect(response.headers.get('cache-control')).toBe('public, max-age=60');
  });

  it('answers a preflight with the CORS headers and no body', () => {
    const response = latest.OPTIONS();
    expect(response.status).toBe(204);
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
    expect(response.headers.get('access-control-allow-methods')).toContain('GET');
  });
});

describe('/extension/download', () => {
  it('redirects to the newest zip', async () => {
    githubAnswers([RELEASE]);
    const response = await download.GET();
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe(ASSET);
  });

  it('redirects to the page when no build is published', async () => {
    githubAnswers([]);
    const response = await download.GET();
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('https://chatofy.example/extension');
  });

  it('redirects to the page when GitHub cannot be asked', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(() => Promise.reject(new TypeError('fetch failed'))),
    );
    const response = await download.GET();
    expect(response.headers.get('location')).toBe('https://chatofy.example/extension');
  });
});

/** The URL a stubbed fetch was asked for, whichever form the caller passed. */
const urlOf = (input: RequestInfo | URL) =>
  typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;

describe('/extension/latest.zip', () => {
  const ZIP = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3, 4]);

  /** The release list from the API, and `asset()` from the asset's own URL. */
  function releaseServes(asset: () => Response) {
    const fetchMock = vi.fn<typeof fetch>((input) =>
      Promise.resolve(urlOf(input) === ASSET ? asset() : Response.json([RELEASE])),
    );
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  }

  it('relays the newest zip with CORS, fetched uncached and bounded in time', async () => {
    const fetchMock = releaseServes(() => new Response(ZIP, { status: 200 }));
    const response = await latestZip.GET();
    expect(response.status).toBe(200);
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(ZIP);
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
    expect(response.headers.get('content-type')).toBe('application/zip');
    expect(response.headers.get('content-length')).toBe(String(ZIP.byteLength));
    expect(response.headers.get('cache-control')).toBe('public, max-age=600');
    const assetCall = fetchMock.mock.calls.find(([input]) => urlOf(input) === ASSET);
    expect(assetCall?.[1]).toMatchObject({ cache: 'no-store', redirect: 'follow' });
    expect(assetCall?.[1]?.signal).toBeInstanceOf(AbortSignal);
  });

  it('answers 404 before the first build', async () => {
    githubAnswers([]);
    const response = await latestZip.GET();
    expect(response.status).toBe(404);
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
    expect(response.headers.get('cache-control')).toBe('public, max-age=60');
  });

  it('answers 502 when the release list cannot be read', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    githubAnswers({ message: 'Server Error' }, 500);
    const response = await latestZip.GET();
    expect(response.status).toBe(502);
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
  });

  it('answers 502 when the asset fails', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    releaseServes(() => new Response('gone', { status: 404 }));
    expect((await latestZip.GET()).status).toBe(502);
  });

  it('answers 502 when the asset times out', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>((input) =>
        urlOf(input) === ASSET
          ? Promise.reject(new DOMException('timed out', 'TimeoutError'))
          : Promise.resolve(Response.json([RELEASE])),
      ),
    );
    expect((await latestZip.GET()).status).toBe(502);
  });

  it('refuses an asset declared larger than 20 MB', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    releaseServes(
      () => new Response(ZIP, { headers: { 'content-length': String(20 * 1024 * 1024 + 1) } }),
    );
    expect((await latestZip.GET()).status).toBe(502);
  });

  it('stops reading an undeclared asset once it passes 20 MB', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    let sent = 0;
    releaseServes(
      () =>
        new Response(
          new ReadableStream<Uint8Array>({
            pull(controller) {
              sent += 1;
              if (sent > 40) controller.close();
              else controller.enqueue(new Uint8Array(1024 * 1024));
            },
          }),
        ),
    );
    expect((await latestZip.GET()).status).toBe(502);
    expect(sent).toBeLessThan(25);
  });

  it('never fetches an asset hosted outside this repository', async () => {
    const fetchMock = vi.fn<typeof fetch>(() =>
      Promise.resolve(
        Response.json([
          {
            ...RELEASE,
            assets: [
              {
                name: 'chatofy-extension.zip',
                size: 1,
                browser_download_url: 'https://evil.example/chatofy-extension.zip',
              },
            ],
          },
        ]),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    expect((await latestZip.GET()).status).toBe(404);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('answers a preflight with the CORS headers', () => {
    const response = latestZip.OPTIONS();
    expect(response.status).toBe(204);
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
  });
});
