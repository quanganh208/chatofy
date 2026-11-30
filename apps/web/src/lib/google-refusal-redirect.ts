import { CONNECT_PATH, connectReturnPath, isCodeChallenge } from '@/lib/extension-sign-in';

/** Why the API would not sign a Google identity in: this account, or the server. */
export type GoogleRefusal = 'google' | 'server';

/** Auth.js's callback-url cookie, under both of its names (https adds the prefix). */
const CALLBACK_URL_COOKIES = ['__Secure-authjs.callback-url', 'authjs.callback-url'];

/**
 * Where the Google sign-in was going to return to, read off the OAuth callback
 * request's cookies. Auth.js stores the `redirectTo` a sign-in started with in this
 * cookie and does not hand it to the `signIn` callback, so the cookie is the only
 * place it can be read from at the moment of a refusal.
 */
export function callbackUrlFromCookies(
  cookieHeader: string | null | undefined,
): string | undefined {
  if (!cookieHeader) return undefined;
  const cookies = new Map<string, string>();
  for (const part of cookieHeader.split(';')) {
    const at = part.indexOf('=');
    if (at > 0) cookies.set(part.slice(0, at).trim(), part.slice(at + 1).trim());
  }
  for (const name of CALLBACK_URL_COOKIES) {
    const raw = cookies.get(name);
    if (raw === undefined) continue;
    try {
      return decodeURIComponent(raw);
    } catch {
      return undefined;
    }
  }
  return undefined;
}

/**
 * Where a refused Google sign-in sends the reader.
 *
 * Normally `/login?error=…`. But a refusal during the extension's "confirm it's you"
 * step happens to someone who is ALREADY signed in, and `/login` sends a signed-in
 * visitor straight home — losing the extension's challenge and the reason with it.
 * So a sign-in that was returning to `/extension/connect` with a well-formed challenge
 * goes back there, carrying the reason, and the page shows it on the step.
 *
 * Only this app's own connect path is honoured, rebuilt from the challenge alone, so
 * nothing else from the cookie reaches the redirect.
 */
export function googleRefusalRedirect(
  callbackUrl: string | undefined,
  reason: GoogleRefusal,
): string {
  if (callbackUrl) {
    try {
      const url = new URL(callbackUrl, 'http://localhost');
      const challenge = url.searchParams.get('challenge');
      if (url.pathname === CONNECT_PATH && isCodeChallenge(challenge)) {
        return `${connectReturnPath(challenge)}&error=${reason}`;
      }
    } catch {
      // An unparseable value is no destination at all; fall through to /login.
    }
  }
  return `/login?error=${reason}`;
}
