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
import { resetExtensionZipMemo } from '@/lib/extension-zip-relay';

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
  resetExtensionZipMemo();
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

  it('adds the release notes as text when the release has them', async () => {
    githubAnswers([
      {
        ...RELEASE,
        body: 'Install steps\n<!-- whats-new -->\n## What’s new\r\n- Faster start\n<!-- /whats-new -->',
      },
    ]);
    const response = await latest.GET();
    expect(await response.json()).toMatchObject({
      version: '0.2.0',
      notes: '## What’s new\n- Faster start',
    });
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

  it('fetches the asset once for concurrent requests, and keeps it for later ones', async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      if (urlOf(input) !== ASSET) return Response.json([RELEASE]);
      await gate;
      return new Response(ZIP, { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
    const assetCalls = () => fetchMock.mock.calls.filter(([input]) => urlOf(input) === ASSET);

    const pending = Array.from({ length: 5 }, () => latestZip.GET());
    // Let every request reach the asset before it answers.
    await vi.waitFor(() => expect(assetCalls()).toHaveLength(1));
    await new Promise((resolve) => setTimeout(resolve, 10));
    release();
    const responses = await Promise.all([...pending, latestZip.GET()]);
    for (const response of responses) {
      expect(response.status).toBe(200);
      expect(new Uint8Array(await response.arrayBuffer())).toEqual(ZIP);
    }
    expect(assetCalls()).toHaveLength(1);
  });

  it('fetches again when the release names a new asset', async () => {
    const NEXT = ASSET.replaceAll('0.2.0', '0.2.1');
    const NEXT_ZIP = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 9]);
    let current = RELEASE;
    const fetchMock = vi.fn<typeof fetch>((input) => {
      const url = urlOf(input);
      if (url === ASSET) return Promise.resolve(new Response(ZIP));
      if (url === NEXT) return Promise.resolve(new Response(NEXT_ZIP));
      return Promise.resolve(Response.json([current]));
    });
    vi.stubGlobal('fetch', fetchMock);
    expect(new Uint8Array(await (await latestZip.GET()).arrayBuffer())).toEqual(ZIP);
    current = {
      ...RELEASE,
      tag_name: 'extension-v0.2.1',
      assets: [{ name: 'chatofy-extension-0.2.1.zip', size: 5, browser_download_url: NEXT }],
    };
    expect(new Uint8Array(await (await latestZip.GET()).arrayBuffer())).toEqual(NEXT_ZIP);
    const assets = fetchMock.mock.calls.map(([input]) => urlOf(input));
    expect(assets.filter((url) => url === ASSET)).toHaveLength(1);
    expect(assets.filter((url) => url === NEXT)).toHaveLength(1);
  });

  it('does not keep a failed fetch: the next request asks again', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    let assetStatus = 503;
    const fetchMock = releaseServes(() =>
      assetStatus === 200 ? new Response(ZIP) : new Response('busy', { status: assetStatus }),
    );
    expect((await latestZip.GET()).status).toBe(502);
    assetStatus = 200;
    expect((await latestZip.GET()).status).toBe(200);
    expect(fetchMock.mock.calls.filter(([input]) => urlOf(input) === ASSET)).toHaveLength(2);
  });

  it('answers a preflight with the CORS headers', () => {
    const response = latestZip.OPTIONS();
    expect(response.status).toBe(204);
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
  });
});
