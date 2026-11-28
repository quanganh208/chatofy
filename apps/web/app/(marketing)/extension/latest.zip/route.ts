import { lookupLatestExtensionRelease } from '@/lib/extension-release';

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
 * a truncated 200.
 *
 * - 200 the zip
 * - 404 when no build has been published yet
 * - 502 when GitHub could not be asked, or the asset could not be fetched whole
 *
 * Exempt from `proxy.ts` by its extension, like `latest.json`.
 */
export const dynamic = 'force-dynamic';

/** The extension refuses a larger download too; a release is a few MB. */
const MAX_ZIP_BYTES = 20 * 1024 * 1024;
/** Bounds the relay when GitHub's storage stalls mid-body. */
const ZIP_FETCH_TIMEOUT_MS = 30_000;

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

/** The asset's bytes, or null when it cannot be had whole within the bounds. */
async function fetchAsset(url: string): Promise<Uint8Array<ArrayBuffer> | null> {
  try {
    const response = await fetch(url, {
      // Never into Next's data cache: it is a multi-megabyte body, and the lookup
      // above already decides how often GitHub is asked which build is current.
      cache: 'no-store',
      redirect: 'follow',
      signal: AbortSignal.timeout(ZIP_FETCH_TIMEOUT_MS),
      headers: { 'user-agent': 'chatofy-web' },
    });
    if (!response.ok || !response.body) {
      console.warn(`[extension-zip] asset answered ${response.status}`);
      return null;
    }
    if (Number(response.headers.get('content-length')) > MAX_ZIP_BYTES) {
      await response.body.cancel();
      console.warn('[extension-zip] asset declares more than the bound');
      return null;
    }
    const chunks: Uint8Array[] = [];
    let received = 0;
    const reader = response.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.byteLength;
      if (received > MAX_ZIP_BYTES) {
        await reader.cancel();
        console.warn('[extension-zip] asset grew past the bound');
        return null;
      }
      chunks.push(value);
    }
    const zip = new Uint8Array(received);
    let offset = 0;
    for (const chunk of chunks) {
      zip.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return zip;
  } catch (error) {
    // Network failure, or the timeout's AbortError.
    console.warn('[extension-zip] asset fetch failed:', (error as Error).message);
    return null;
  }
}

export async function GET() {
  const lookup = await lookupLatestExtensionRelease();
  if (lookup.status === 'none') return failed(404);
  if (lookup.status === 'unavailable') return failed(502);

  const zip = await fetchAsset(lookup.release.assetUrl);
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
