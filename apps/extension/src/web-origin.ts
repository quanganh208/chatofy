/**
 * The web app's address, in the two forms the build needs it.
 *
 * Kept free of `import.meta.env` for the same reason as `api-host-permission.ts`:
 * `wxt.config.ts` loads this under plain Node to write the manifest, and
 * `settings.ts` re-exports the fallback for the bundle, so the manifest and the
 * code that checks a sender's origin can never be built against different hosts.
 */

/** The development fallback, for the manifest and the bundle alike. */
export const DEV_WEB_BASE_URL = 'http://localhost:3001';

/**
 * The `externally_connectable` match for the web app: its exact origin, every path.
 *
 * Only this origin may message the worker, and only to hand over a sign-in code
 * (`src/web-sign-in.ts`). The port is kept, unlike the API's host permission:
 * this is a list of pages allowed to talk to the extension, and a different port
 * on the same host is a different web app.
 */
export function webConnectableMatch(webBaseUrl: string | undefined): string {
  const url = new URL(webBaseUrl || DEV_WEB_BASE_URL);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error(`WXT_WEB_BASE_URL must be http(s), got ${url.protocol}`);
  }
  return `${url.origin}/*`;
}
