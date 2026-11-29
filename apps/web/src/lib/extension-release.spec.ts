import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  EXTENSION_REPO,
  RELEASE_FAILURE_BACKOFF_MS,
  RELEASE_NOTES_MAX_CHARS,
  RELEASE_REVALIDATE_SECONDS,
  lookupLatestExtensionRelease,
  pickLatestExtensionRelease,
  releaseNotesText,
  resetExtensionReleaseMemo,
} from './extension-release';

const download = (name: string, tag: string) =>
  `https://github.com/${EXTENSION_REPO}/releases/download/${tag}/${name}`;

/** A release as GitHub lists it, trimmed to the fields the module reads. */
function release(
  tag: string,
  overrides: Partial<{
    draft: boolean;
    prerelease: boolean;
    published_at: string | null;
    body: string | null | undefined;
    assets: { name: string; size: number; browser_download_url: string }[];
  }> = {},
) {
  return {
    tag_name: tag,
    draft: false,
    prerelease: false,
    html_url: `https://github.com/${EXTENSION_REPO}/releases/tag/${tag}`,
    published_at: '2026-11-28T12:00:00Z',
    body: '<!-- whats-new -->\nnotes\n<!-- /whats-new -->',
    assets: [
      {
        name: 'chatofy-extension.zip',
        size: 1_234_567,
        browser_download_url: download('chatofy-extension.zip', tag),
      },
    ],
    ...overrides,
  };
}

const answering = (body: unknown, status = 200) =>
  vi.fn<typeof fetch>(() => Promise.resolve(Response.json(body, { status })));

afterEach(() => {
  resetExtensionReleaseMemo();
  vi.restoreAllMocks();
});

describe('pickLatestExtensionRelease', () => {
  it('picks the highest version, not the first listed or the newest date', () => {
    const picked = pickLatestExtensionRelease([
      release('extension-v0.9.0', { published_at: '2026-12-30T00:00:00Z' }),
      release('extension-v0.10.0', { published_at: '2026-12-01T00:00:00Z' }),
      release('extension-v0.2.0'),
    ]);
    expect(picked).toEqual({
      version: '0.10.0',
      publishedAt: '2026-12-01T00:00:00Z',
      releaseUrl: `https://github.com/${EXTENSION_REPO}/releases/tag/extension-v0.10.0`,
      assetUrl: download('chatofy-extension.zip', 'extension-v0.10.0'),
      size: 1_234_567,
      notes: 'notes',
    });
  });

  it('ignores drafts, prereleases and unpublished releases', () => {
    const picked = pickLatestExtensionRelease([
      release('extension-v0.4.0', { draft: true }),
      release('extension-v0.3.0', { prerelease: true }),
      release('extension-v0.5.0', { published_at: null }),
      release('extension-v0.2.0'),
    ]);
    expect(picked?.version).toBe('0.2.0');
  });

  it('ignores tags that are not extension-vX.Y.Z', () => {
    expect(
      pickLatestExtensionRelease([
        release('v9.0.0'),
        release('api-v3.0.0'),
        release('extension-v1.0'),
        release('extension-v1.0.0-beta.1'),
      ]),
    ).toBeNull();
  });

  it('ignores a release with no zip, or a zip hosted anywhere but this repository', () => {
    const picked = pickLatestExtensionRelease([
      release('extension-v0.4.0', {
        assets: [{ name: 'notes.txt', size: 3, browser_download_url: download('notes.txt', 'x') }],
      }),
      release('extension-v0.3.0', {
        assets: [
          {
            name: 'chatofy-extension-0.3.0.zip',
            size: 3,
            browser_download_url: 'https://evil.example/chatofy-extension-0.3.0.zip',
          },
        ],
      }),
      release('extension-v0.2.0'),
    ]);
    expect(picked?.version).toBe('0.2.0');
  });

  it('accepts the per-version name earlier releases used, over any other zip', () => {
    const tag = 'extension-v0.2.0';
    const picked = pickLatestExtensionRelease([
      release(tag, {
        assets: [
          { name: 'sources.zip', size: 9, browser_download_url: download('sources.zip', tag) },
          {
            name: 'chatofy-extension-0.2.0.zip',
            size: 7,
            browser_download_url: download('chatofy-extension-0.2.0.zip', tag),
          },
        ],
      }),
    ]);
    expect(picked?.size).toBe(7);
  });

  it('prefers the stable asset name over the per-version one', () => {
    const tag = 'extension-v0.4.0';
    const picked = pickLatestExtensionRelease([
      release(tag, {
        assets: [
          {
            name: 'chatofy-extension-0.4.0.zip',
            size: 7,
            browser_download_url: download('chatofy-extension-0.4.0.zip', tag),
          },
          {
            name: 'chatofy-extension.zip',
            size: 8,
            browser_download_url: download('chatofy-extension.zip', tag),
          },
        ],
      }),
    ]);
    expect(picked?.assetUrl).toBe(download('chatofy-extension.zip', tag));
  });

  it('returns null for an empty list', () => {
    expect(pickLatestExtensionRelease([])).toBeNull();
  });
});

describe('release notes', () => {
  const whatsNew = (text: string) =>
    `Install steps\n<!-- whats-new -->\n${text}\n<!-- /whats-new -->\nMore`;

  it("carries the what's-new section as notes, and leaves them out when it is empty or missing", () => {
    expect(
      pickLatestExtensionRelease([release('extension-v0.2.0', { body: whatsNew('- Faster') })]),
    ).toMatchObject({ notes: '- Faster' });
    for (const body of [null, '', '  \n\n ', undefined, whatsNew('  \n '), 'Install steps only']) {
      const picked = pickLatestExtensionRelease([release('extension-v0.2.0', { body })]);
      expect(picked).not.toBeNull();
      expect(picked).not.toHaveProperty('notes');
    }
  });

  it('reads a body that is not a string as no notes, without dropping the release', async () => {
    for (const body of [42, { text: 'x' }, ['a']]) {
      const lookup = await lookupLatestExtensionRelease(
        answering([{ ...release('extension-v0.2.0'), body }]),
      );
      expect(lookup.status).toBe('found');
      expect(lookup.status === 'found' && 'notes' in lookup.release).toBe(false);
      resetExtensionReleaseMemo();
    }
  });

  it('unifies line endings, drops HTML comments and collapses blank runs', () => {
    expect(
      releaseNotesText(whatsNew('<!-- hint -->\r\n## New  \r\n\r\n\r\n\r\n- One\r- Two  ')),
    ).toBe('## New\n\n- One\n- Two');
  });

  it('keeps markup as text: nothing is stripped but comments', () => {
    expect(releaseNotesText(whatsNew('<img src=x onerror=alert(1)> **bold**'))).toBe(
      '<img src=x onerror=alert(1)> **bold**',
    );
  });

  it('cuts an oversized body at a word boundary inside the cap, with an ellipsis', () => {
    const notes = releaseNotesText(whatsNew('word '.repeat(1_000)))!;
    expect([...notes].length).toBeLessThanOrEqual(RELEASE_NOTES_MAX_CHARS);
    expect(notes.endsWith('word…')).toBe(true);
  });

  it('never splits a surrogate pair when it cuts', () => {
    const notes = releaseNotesText(whatsNew('😀'.repeat(RELEASE_NOTES_MAX_CHARS + 10)))!;
    expect([...notes]).toHaveLength(RELEASE_NOTES_MAX_CHARS);
    expect(notes.at(-2)).toBe('😀'.at(-1));
    expect(notes.endsWith('…')).toBe(true);
  });
});

describe('lookupLatestExtensionRelease', () => {
  it('asks the release list unauthenticated, with a user agent, through the fetch cache', async () => {
    const fetchImpl = answering([release('extension-v0.2.0')]);
    await expect(lookupLatestExtensionRelease(fetchImpl)).resolves.toMatchObject({
      status: 'found',
      release: { version: '0.2.0' },
    });

    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe(`https://api.github.com/repos/${EXTENSION_REPO}/releases?per_page=30`);
    const headers = init?.headers as Record<string, string>;
    expect(headers['user-agent']).toBeTruthy();
    expect(headers).not.toHaveProperty('authorization');
    expect(init?.next).toEqual({ revalidate: RELEASE_REVALIDATE_SECONDS });
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it('answers none when no extension build is published', async () => {
    await expect(lookupLatestExtensionRelease(answering([]))).resolves.toEqual({ status: 'none' });
  });

  it('answers unavailable on a non-2xx answer', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await expect(
      lookupLatestExtensionRelease(answering({ message: 'API rate limit exceeded' }, 403)),
    ).resolves.toEqual({ status: 'unavailable' });
  });

  it('answers unavailable when the body is not a release list', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await expect(lookupLatestExtensionRelease(answering({ releases: [] }))).resolves.toEqual({
      status: 'unavailable',
    });
  });

  it('answers unavailable, never throws, when the request fails', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const failing = vi.fn<typeof fetch>(() => Promise.reject(new TypeError('fetch failed')));
    await expect(lookupLatestExtensionRelease(failing)).resolves.toEqual({ status: 'unavailable' });
  });

  it('keeps answering with the last build GitHub reported while it refuses', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await lookupLatestExtensionRelease(answering([release('extension-v0.2.0')]), () => 0);
    await expect(
      lookupLatestExtensionRelease(answering({ message: 'API rate limit exceeded' }, 403), () => 1),
    ).resolves.toMatchObject({ status: 'found', release: { version: '0.2.0' } });
  });

  it('does not ask GitHub again until the backoff after a failure has passed', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await lookupLatestExtensionRelease(answering({}, 403), () => 0);

    const during = answering([release('extension-v0.2.0')]);
    await expect(
      lookupLatestExtensionRelease(during, () => RELEASE_FAILURE_BACKOFF_MS - 1),
    ).resolves.toEqual({ status: 'unavailable' });
    expect(during).not.toHaveBeenCalled();

    const after = answering([release('extension-v0.2.0')]);
    await expect(
      lookupLatestExtensionRelease(after, () => RELEASE_FAILURE_BACKOFF_MS),
    ).resolves.toMatchObject({ status: 'found' });
    expect(after).toHaveBeenCalledOnce();
  });
});
