import { serverEnv } from '@/config/server-env';
import { getLocale, getT } from '@/i18n/server';
import { extensionMarkdown } from '@/lib/extension-markdown';
import { lookupLatestExtensionRelease } from '@/lib/extension-release';
import { machineReadableHeaders } from '@/lib/landing-markdown';

/**
 * `/extension.md`: the extension page's markdown twin, in the reader's locale. The page
 * advertises it with `<link rel="alternate" type="text/markdown">`.
 *
 * The release is looked up as the page looks it up, so the twin names the page's
 * version, or says what the page says when there is none. Exempt from `proxy.ts` by
 * its extension, like every other file-shaped path.
 */
export const dynamic = 'force-dynamic';

export async function GET() {
  const [t, locale, lookup] = await Promise.all([
    getT(),
    getLocale(),
    lookupLatestExtensionRelease(),
  ]);
  return new Response(extensionMarkdown(t, serverEnv.WEB_BASE_URL, locale, lookup), {
    headers: machineReadableHeaders('text/markdown'),
  });
}
