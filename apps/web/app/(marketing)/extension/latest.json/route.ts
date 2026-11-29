import { serverEnv } from '@/config/server-env';
import { lookupLatestExtensionRelease } from '@/lib/extension-release';

/**
 * `/extension/latest.json`: the newest extension build, for the extension's own popup.
 *
 * The popup fetches this cross-origin from a `chrome-extension://` page to say a newer
 * build is out, so the answer carries `Access-Control-Allow-Origin: *`. Nothing here is
 * private — it restates a public GitHub release — and no cookie is read or needed.
 *
 * `downloadUrl` is this site's `/extension/download`, not GitHub's asset URL, so a popup
 * already in the field keeps working if the hosting ever moves.
 *
 * - 200 `{ version, publishedAt, downloadUrl, releaseUrl, size, notes? }`; `notes` is the
 *   release body as text (never HTML), at most 2,000 characters, absent when empty
 * - 404 `{ version: null }` when no build has been published yet
 * - 502 `{ version: null }` when GitHub could not be asked
 *
 * Rendered per request because it reads `WEB_BASE_URL` (see
 * `crawler-surfaces-are-dynamic.spec.ts`); GitHub itself is asked at most once every ten
 * minutes through the fetch cache. Exempt from `proxy.ts` by
 * its extension, like every file-shaped path.
 */
export const dynamic = 'force-dynamic';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
} as const;

/** A found or absent build is cached as long as the lookup is. */
const CACHE_FOUND = 'public, max-age=600';
/** A failure briefly, so a popup notices recovery within a minute rather than ten. */
const CACHE_FAILED = 'public, max-age=60';

export async function GET() {
  const lookup = await lookupLatestExtensionRelease();

  if (lookup.status === 'found') {
    const { release } = lookup;
    return Response.json(
      {
        version: release.version,
        publishedAt: release.publishedAt,
        downloadUrl: new URL('/extension/download', serverEnv.WEB_BASE_URL).toString(),
        releaseUrl: release.releaseUrl,
        size: release.size,
        // Optional: absent when the release has none. Older popups ignore it.
        ...(release.notes === undefined ? {} : { notes: release.notes }),
      },
      { status: 200, headers: { ...CORS_HEADERS, 'Cache-Control': CACHE_FOUND } },
    );
  }

  return Response.json(
    { version: null },
    {
      status: lookup.status === 'none' ? 404 : 502,
      headers: {
        ...CORS_HEADERS,
        'Cache-Control': lookup.status === 'none' ? CACHE_FOUND : CACHE_FAILED,
      },
    },
  );
}

/** A plain GET never preflights, but a caller that adds a header would; answer it. */
export function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: { ...CORS_HEADERS, 'Access-Control-Max-Age': '86400' },
  });
}
