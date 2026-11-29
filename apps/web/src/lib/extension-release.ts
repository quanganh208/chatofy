import { z } from 'zod';

/**
 * Where the browser extension is published, and how the website finds the newest build.
 *
 * The extension is not in the Chrome Web Store. Each release is a load-unpacked zip on
 * this repository's GitHub Releases, tagged `extension-vX.Y.Z` with one asset named
 * `chatofy-extension.zip` whose one top-level folder is `chatofy-extension/`, so every
 * version unzips over the last. Releases before that named the asset
 * `chatofy-extension-X.Y.Z.zip` and still count. The same repository tags other things
 * too, so the lookup filters by the tag prefix rather than trusting "latest release".
 *
 * Four readers share this one module so they cannot disagree about which build is
 * current: the `/extension` page, `/extension/download` (a redirect to the zip),
 * `/extension/latest.json` (what the extension's popup polls to say a newer build is out)
 * and `/extension/latest.zip` (the zip's bytes, for the extension's own updater).
 *
 * The lookup never throws. Every failure — network, timeout, a non-2xx, a body that is
 * not a release list — collapses into `unavailable`, which each reader answers on its
 * own terms: the page says it cannot check right now, the redirect falls back to the
 * page, the JSON answers 502.
 */

export const EXTENSION_REPO = 'quanganh208/chatofy';

/** The repository's release list, for the page's release-notes link when no build exists. */
export const EXTENSION_RELEASES_PAGE = `https://github.com/${EXTENSION_REPO}/releases`;

const RELEASES_API = `https://api.github.com/repos/${EXTENSION_REPO}/releases?per_page=30`;

/**
 * Only a zip under this repository's own release downloads is ever handed out. The list
 * comes from GitHub, but `/extension/download` turns one of its fields into a redirect,
 * and a redirect that follows whatever URL the data names is an open redirect the day
 * that data is wrong.
 */
const DOWNLOAD_PREFIX = `https://github.com/${EXTENSION_REPO}/releases/download/`;

/**
 * Reused for ten minutes by Next's data cache. Unauthenticated, the GitHub API allows
 * this server's address 60 requests an hour; at one per ten minutes the page, the
 * redirect and every popup polling the JSON share six.
 */
export const RELEASE_REVALIDATE_SECONDS = 600;

/** Bounds the page's time to first byte when GitHub hangs rather than refuses. */
export const RELEASE_TIMEOUT_MS = 5_000;

/** The release asset's name since releases unzip into one stable folder. */
export const RELEASE_ASSET_NAME = 'chatofy-extension.zip';

const TAG_PATTERN = /^extension-v(\d+)\.(\d+)\.(\d+)$/;

/** The fields this module reads from `GET /repos/{owner}/{repo}/releases`; the rest is ignored. */
const releaseListSchema = z.array(
  z.object({
    tag_name: z.string(),
    draft: z.boolean(),
    prerelease: z.boolean(),
    html_url: z.string().url(),
    published_at: z.string().nullable(),
    // The release's notes. A body of any other shape reads as no notes rather than
    // failing the whole list: the notes are a courtesy, the build is the point.
    body: z.string().nullish().catch(null),
    assets: z.array(
      z.object({
        name: z.string(),
        size: z.number().int().nonnegative(),
        browser_download_url: z.string().url(),
      }),
    ),
  }),
);

export interface ExtensionRelease {
  /** `X.Y.Z`, without the tag prefix. */
  version: string;
  /** ISO 8601, as GitHub reports it. */
  publishedAt: string;
  /** The release's own page on GitHub: its notes. */
  releaseUrl: string;
  /** The zip itself. */
  assetUrl: string;
  /** The zip's size in bytes. */
  size: number;
  /**
   * The release's notes as plain or markdown text, normalised and capped by
   * `releaseNotesText`; absent when the release has none.
   */
  notes?: string;
}

export type ExtensionReleaseLookup =
  { status: 'found'; release: ExtensionRelease } | { status: 'none' } | { status: 'unavailable' };

type ReleaseList = z.infer<typeof releaseListSchema>;

/**
 * The most of a release's notes `/extension/latest.json` hands out. The extension's
 * update page shows them as "what's new"; a body longer than this is a changelog that
 * belongs on the release page.
 */
export const RELEASE_NOTES_MAX_CHARS = 2_000;

/**
 * The part of a release body written for the reader. The rest of a body is install
 * instructions for someone on GitHub, which an extension already installed has no use
 * for, so a release without this section has no notes to show. The release workflow
 * writes it from `apps/extension/whats-new.txt`.
 */
const WHATS_NEW_SECTION = /<!-- whats-new -->\n?([\s\S]*?)<!-- \/whats-new -->/;

/**
 * A release body as the extension may show it: only its what's-new section, line endings unified, HTML comments
 * dropped, trailing spaces and runs of blank lines collapsed, cut to at most
 * `RELEASE_NOTES_MAX_CHARS` code points with an ellipsis, and `undefined` when
 * nothing is left. It stays text: the reader never renders it as HTML.
 *
 * The cut counts code points, so it cannot split a surrogate pair, and lands on the
 * last line break or space in the budget's second half when there is one, so it does
 * not end mid-word.
 */
export function releaseNotesText(body: string | null | undefined): string | undefined {
  if (typeof body !== 'string') return undefined;
  const section = WHATS_NEW_SECTION.exec(body.replace(/\r\n?/g, '\n'));
  if (!section) return undefined;
  const text = section[1]!
    // A release template's hints to the writer, never meant to be shown.
    .replace(/<!--[\s\S]*?-->/g, '')
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (text === '') return undefined;
  const points = [...text];
  if (points.length <= RELEASE_NOTES_MAX_CHARS) return text;
  const head = points.slice(0, RELEASE_NOTES_MAX_CHARS - 1).join('');
  const breakAt = Math.max(head.lastIndexOf('\n'), head.lastIndexOf(' '));
  const cut = breakAt > head.length / 2 ? head.slice(0, breakAt) : head;
  return `${cut.trimEnd()}…`;
}

function parseVersion(tag: string): [number, number, number] | null {
  const match = TAG_PATTERN.exec(tag);
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function compareVersions(a: readonly number[], b: readonly number[]): number {
  for (let i = 0; i < 3; i += 1) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

/**
 * The newest published extension build in a release list, or `null` when there is none.
 *
 * Highest version wins, not newest date: a hotfix to an older line published after a
 * newer release must not be offered as the update. Drafts and prereleases are skipped,
 * as are tags that are not `extension-vX.Y.Z` and releases without a zip.
 */
export function pickLatestExtensionRelease(releases: ReleaseList): ExtensionRelease | null {
  let best: { parts: [number, number, number]; release: ExtensionRelease } | null = null;

  for (const release of releases) {
    if (release.draft || release.prerelease || !release.published_at) continue;
    const parts = parseVersion(release.tag_name);
    if (!parts) continue;
    const version = parts.join('.');
    const zips = release.assets.filter(
      (asset) =>
        asset.name.toLowerCase().endsWith('.zip') &&
        asset.browser_download_url.startsWith(DOWNLOAD_PREFIX),
    );
    // The name the release workflow gives it, then the per-version name earlier releases
    // used, else the only zip there is.
    const named = (name: string) => zips.find((candidate) => candidate.name === name);
    const asset = named(RELEASE_ASSET_NAME) ?? named(`chatofy-extension-${version}.zip`) ?? zips[0];
    if (!asset) continue;
    if (best && compareVersions(parts, best.parts) <= 0) continue;
    const notes = releaseNotesText(release.body);
    best = {
      parts,
      release: {
        version,
        publishedAt: release.published_at,
        releaseUrl: release.html_url,
        assetUrl: asset.browser_download_url,
        size: asset.size,
        ...(notes === undefined ? {} : { notes }),
      },
    };
  }

  return best?.release ?? null;
}

/**
 * How long a failed lookup keeps this process from asking GitHub again. Next's data
 * cache stores only successful responses, so without this every request after a
 * refusal — a 403 once the shared 60-an-hour budget is spent — would ask again and
 * spend nothing but more of it.
 */
export const RELEASE_FAILURE_BACKOFF_MS = 60_000;

/**
 * The last answer GitHub gave, and when this process may ask again after a failure.
 * Per process, which is all it needs to be: one web container serves the site.
 */
const memo: { lastGood: ExtensionReleaseLookup | null; retryAfter: number } = {
  lastGood: null,
  retryAfter: 0,
};

/** For the spec: forget the remembered answer and any backoff. */
export function resetExtensionReleaseMemo(): void {
  memo.lastGood = null;
  memo.retryAfter = 0;
}

/**
 * The newest extension build, as `fetchLatestExtensionRelease` reports it, except that a
 * failure is answered with the last build this process saw rather than `unavailable`,
 * and a failure is not retried for `RELEASE_FAILURE_BACKOFF_MS`. A GitHub outage or an
 * exhausted rate limit then keeps the download button and the popup's notice working
 * on the build that was current a moment ago.
 *
 * `fetchImpl` and `now` exist for the spec; every caller in the app passes nothing.
 */
export async function lookupLatestExtensionRelease(
  fetchImpl: typeof fetch = fetch,
  now: () => number = Date.now,
): Promise<ExtensionReleaseLookup> {
  if (now() < memo.retryAfter) return memo.lastGood ?? { status: 'unavailable' };
  const lookup = await fetchLatestExtensionRelease(fetchImpl);
  if (lookup.status === 'unavailable') {
    memo.retryAfter = now() + RELEASE_FAILURE_BACKOFF_MS;
    return memo.lastGood ?? lookup;
  }
  memo.lastGood = lookup;
  return lookup;
}

/**
 * Asks GitHub for the release list and picks the newest extension build.
 */
async function fetchLatestExtensionRelease(
  fetchImpl: typeof fetch,
): Promise<ExtensionReleaseLookup> {
  try {
    const response = await fetchImpl(RELEASES_API, {
      headers: {
        accept: 'application/vnd.github+json',
        'x-github-api-version': '2022-11-28',
        // GitHub refuses API requests without one. Generic on purpose.
        'user-agent': 'chatofy-web',
      },
      next: { revalidate: RELEASE_REVALIDATE_SECONDS },
      signal: AbortSignal.timeout(RELEASE_TIMEOUT_MS),
    });
    if (!response.ok) {
      console.warn(`[extension-release] GitHub answered ${response.status}`);
      return { status: 'unavailable' };
    }
    const parsed = releaseListSchema.safeParse(await response.json());
    if (!parsed.success) {
      console.warn('[extension-release] GitHub returned a body that is not a release list');
      return { status: 'unavailable' };
    }
    const release = pickLatestExtensionRelease(parsed.data);
    return release ? { status: 'found', release } : { status: 'none' };
  } catch (error) {
    // Network failure, the timeout's AbortError, or a body that is not JSON.
    console.warn('[extension-release] GitHub lookup failed:', (error as Error).message);
    return { status: 'unavailable' };
  }
}
