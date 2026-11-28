import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * `/extension/latest.json` and `/extension/download` against a stubbed GitHub.
 *
 * The JSON is read cross-origin by the extension's popup, so its CORS header is part of
 * the contract: without it the popup sees a network error, not a version. The redirect
 * must never strand a visitor — no build, or no GitHub, sends them to the page.
 */
vi.mock('@/config/server-env', () => ({ serverEnv: { WEB_BASE_URL: 'https://chatofy.example' } }));

import * as latest from './latest.json/route';
import * as download from './download/route';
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
