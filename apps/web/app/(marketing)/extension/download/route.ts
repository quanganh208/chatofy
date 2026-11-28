import { serverEnv } from '@/config/server-env';
import { lookupLatestExtensionRelease } from '@/lib/extension-release';

/**
 * `/extension/download`: a stable address for the newest extension zip.
 *
 * The page's Download button and the popup's update notice both point here rather
 * than at GitHub, so neither has to know a version number. It answers 302 to the
 * release asset, or — when no build is published yet, or GitHub cannot be asked — 302
 * to `/extension`, which says which of the two it is.
 *
 * Absolute targets from `WEB_BASE_URL`, not from the request: behind the tunnel the
 * request's own host is the container's, and a redirect there leaves the site.
 */
export const dynamic = 'force-dynamic';

export async function GET() {
  const lookup = await lookupLatestExtensionRelease();
  const target =
    lookup.status === 'found'
      ? lookup.release.assetUrl
      : new URL('/extension', serverEnv.WEB_BASE_URL).toString();
  // Not cached by the browser: the next build must be reachable from the same address
  // as soon as it is published.
  return new Response(null, {
    status: 302,
    headers: { Location: target, 'Cache-Control': 'no-store' },
  });
}
