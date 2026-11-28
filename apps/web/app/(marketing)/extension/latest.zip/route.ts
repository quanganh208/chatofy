import { lookupLatestExtensionRelease } from '@/lib/extension-release';
import { extensionZipBytes } from '@/lib/extension-zip-relay';

/**
 * `/extension/latest.zip`: the newest extension build's bytes, for the extension's own
 * updater.
 *
 * The updater runs on a `chrome-extension://` page and has no host permission for
 * GitHub, whose asset URL redirects to a storage host besides. This site already answers
 * the popup with `Access-Control-Allow-Origin: *`, so it relays the zip under the same
 * header. Nothing here is private: it is a public release asset.
 *
 * Only an asset under this repository's own release downloads is ever fetched —
 * `lookupLatestExtensionRelease` refuses any other URL — so this is not a proxy for
 * whatever a release list names. The relay is bounded in size and time, and buffered
 * whole before answering, so a caller gets the complete zip or an error status, never
 * a truncated 200. The bytes are held in process per asset URL
 * (`extension-zip-relay.ts`), so GitHub is asked for each build once, not per caller.
 *
 * - 200 the zip
 * - 404 when no build has been published yet
 * - 502 when GitHub could not be asked, or the asset could not be fetched whole
 *
 * Exempt from `proxy.ts` by its extension, like `latest.json`.
 */
export const dynamic = 'force-dynamic';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
} as const;

/** As long as `latest.json` keeps its answer, so the two name the same build. */
const CACHE_FOUND = 'public, max-age=600';
/** A missing or failed build briefly, so recovery shows within a minute. */
const CACHE_FAILED = 'public, max-age=60';

function failed(status: 404 | 502): Response {
  return new Response(null, {
    status,
    headers: { ...CORS_HEADERS, 'Cache-Control': CACHE_FAILED },
  });
}

export async function GET() {
  const lookup = await lookupLatestExtensionRelease();
  if (lookup.status === 'none') return failed(404);
  if (lookup.status === 'unavailable') return failed(502);

  const zip = await extensionZipBytes(lookup.release.assetUrl);
  if (!zip) return failed(502);
  return new Response(zip, {
    status: 200,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/zip',
      'Content-Length': String(zip.byteLength),
      'Content-Disposition': 'attachment; filename="chatofy-extension.zip"',
      'Cache-Control': CACHE_FOUND,
    },
  });
}

/** A plain GET never preflights, but a caller that adds a header would; answer it. */
export function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: { ...CORS_HEADERS, 'Access-Control-Max-Age': '86400' },
  });
}
