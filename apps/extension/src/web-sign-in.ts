import type { AuthSession } from '@chatofy/types';
import { LOCALE_KEY, markLocaleChanged } from './stored-locale';
import { PENDING_PREFERENCES_KEY, PREFERENCES_KEY } from './preferences-cache';
import { saveTokens } from './token-storage';

/**
 * Signing the extension in through the web app, instead of a form in the extension.
 *
 * An extension page cannot host Google sign-in, a password manager's autofill on the
 * real origin, or the account's own recovery paths — the web app has all three.
 * So the extension (the welcome page or Settings › Account) only starts the
 * handshake and the web app finishes it:
 *
 * 1. The extension page makes a one-off `verifier`, stores it in `storage.session` and
 *    opens `/extension/connect` with `challenge = base64url(sha256(verifier))`.
 * 2. The signed-in web page asks the API for a short-lived code bound to that
 *    challenge and hands the code to this extension (`onMessageExternal`).
 * 3. The worker trades the code AND the verifier for a session. The verifier
 *    never left this browser, so a code read off the page by anyone else is
 *    worth nothing — the same reasoning as OAuth's PKCE.
 *
 * `storage.session` rather than `local`: the verifier is only useful for the
 * minutes the handshake takes, and a browser restart should forget it.
 */

/** Where the pending handshake lives. The worker and the sign-in pages both read it. */
export const PENDING_WEB_SIGN_IN_KEY = 'pendingWebSignIn';

/**
 * How long a started handshake is still worth waiting for. The API's code lives
 * sixty seconds, but the person may need to sign in or register first, and a
 * stale pending state is cheap: the next click starts a new one.
 */
export const PENDING_WEB_SIGN_IN_TTL_MS = 10 * 60 * 1000;

/** The one message the web app may send, and how it is recognised. */
export const WEB_SIGN_IN_MESSAGE_TYPE = 'chatofy:web-sign-in';

/** The exchange is bounded like every other auth call here (`access-token.ts`). */
const EXCHANGE_TIMEOUT_MS = 5000;

export interface PendingWebSignIn {
  verifier: string;
  createdAt: number;
}

/** What the worker answers the web page with. */
export type WebSignInResponse = { ok: true } | { ok: false; reason: 'expired' | 'failed' };

function base64url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** `base64url(SHA-256(verifier))`, the S256 transform the API checks. */
export async function challengeFor(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return base64url(new Uint8Array(digest));
}

/** The page that finishes the handshake, for a given challenge. */
export function connectUrl(webBaseUrl: string, challenge: string): string {
  return `${webBaseUrl}/extension/connect?challenge=${encodeURIComponent(challenge)}`;
}

/**
 * The handshake in progress, if there is one still worth finishing.
 *
 * A value that is malformed or older than the TTL reads as none. It is not
 * removed here: a sign-in page reads this on every open, and a read that writes is a
 * storage event every other listener has to sort through.
 */
export async function loadPendingWebSignIn(now = Date.now()): Promise<PendingWebSignIn | null> {
  const stored = await chrome.storage.session.get(PENDING_WEB_SIGN_IN_KEY);
  const value = stored[PENDING_WEB_SIGN_IN_KEY] as Partial<PendingWebSignIn> | undefined;
  if (
    typeof value?.verifier !== 'string' ||
    value.verifier.length === 0 ||
    typeof value.createdAt !== 'number'
  ) {
    return null;
  }
  if (now - value.createdAt > PENDING_WEB_SIGN_IN_TTL_MS) return null;
  return { verifier: value.verifier, createdAt: value.createdAt };
}

/**
 * Call `listener` with whether a handshake is pending, whenever another context
 * starts or ends one — the worker clears it after a 401, and an open sign-in page
 * would otherwise keep saying "waiting" for a code that was already spent.
 * Returns the unsubscribe.
 */
export function onPendingWebSignInChanged(listener: (pending: boolean) => void): () => void {
  const onChanged = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    const change = changes[PENDING_WEB_SIGN_IN_KEY];
    if (area === 'session' && change !== undefined) listener(change.newValue !== undefined);
  };
  chrome.storage.onChanged.addListener(onChanged);
  return () => chrome.storage.onChanged.removeListener(onChanged);
}

export async function clearPendingWebSignIn(): Promise<void> {
  await chrome.storage.session.remove(PENDING_WEB_SIGN_IN_KEY);
}

/**
 * Start a new handshake and return the page to open for it.
 *
 * Every call replaces the previous verifier, so only the tab opened last can
 * complete — a code minted for an older tab fails the challenge check.
 */
export async function beginWebSignIn(webBaseUrl: string, now = Date.now()): Promise<string> {
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const pending: PendingWebSignIn = { verifier, createdAt: now };
  await chrome.storage.session.set({ [PENDING_WEB_SIGN_IN_KEY]: pending });
  return connectUrl(webBaseUrl, await challengeFor(verifier));
}

/**
 * Open the sign-in page in a tab: the one way in, from the welcome and settings pages and from the
 * overlay alike. The tab is the caller's to supply only in tests; both real
 * callers open it with `chrome.tabs.create`.
 *
 * A handshake still pending is reused rather than replaced. Starting a new one
 * overwrites the verifier, so a double-click, or the overlay pressed while the
 * first page's tab is still open, would leave the first tab holding a code that can
 * no longer be spent. Only with nothing pending does a fresh one start.
 */
export async function openWebSignIn(
  webBaseUrl: string,
  openTab: (url: string) => Promise<unknown> = (url) => chrome.tabs.create({ url }),
): Promise<void> {
  const url = (await resumeWebSignInUrl(webBaseUrl)) ?? (await beginWebSignIn(webBaseUrl));
  await openTab(url);
}

/** The same page again, for the handshake already in progress; `null` if none is. */
export async function resumeWebSignInUrl(webBaseUrl: string): Promise<string | null> {
  const pending = await loadPendingWebSignIn();
  return pending ? connectUrl(webBaseUrl, await challengeFor(pending.verifier)) : null;
}

/**
 * The code, if this is the web app's sign-in message from the web app's origin.
 *
 * `externally_connectable` already limits which pages can reach the worker, but
 * that list is a manifest property and this is the line that has to hold if it
 * is ever widened: anything not from `webOrigin`, or not shaped like the one
 * message, is ignored without an answer.
 */
export function webSignInCodeOf(
  message: unknown,
  sender: Pick<chrome.runtime.MessageSender, 'origin' | 'url'>,
  webOrigin: string,
): string | null {
  if (sender.origin !== webOrigin) return null;
  if (typeof message !== 'object' || message === null) return null;
  const { type, code } = message as { type?: unknown; code?: unknown };
  if (type !== WEB_SIGN_IN_MESSAGE_TYPE) return null;
  // The API mints 32 random bytes, base64url: exactly 43 characters.
  if (typeof code !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(code)) return null;
  return code;
}

/**
 * Trade the web app's code and this browser's verifier for a session.
 *
 * - no pending verifier, or a 401 → `expired`: the code, the verifier or the
 *   handshake ran out, and the remedy is starting again from the welcome or settings page.
 * - unreachable, slower than five seconds, 5xx, 429 or an unreadable 200 →
 *   `failed`: nothing is known, and trying again may work.
 *
 * The pending verifier is cleared once the API has given a verdict on it:
 * success, or a 401. The API spends the code on any attempt, a wrong verifier
 * included, so after a 401 the handshake cannot finish and the popup should
 * offer a fresh start rather than wait on it. Anything that never reached a
 * verdict keeps it, so a retry from the same tab can still finish.
 */
export async function completeWebSignIn(
  apiBaseUrl: string,
  code: string,
): Promise<WebSignInResponse> {
  const pending = await loadPendingWebSignIn();
  if (pending === null) return { ok: false, reason: 'expired' };

  let res: Response;
  try {
    res = await fetch(`${apiBaseUrl}/auth/extension/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code, codeVerifier: pending.verifier }),
      signal: AbortSignal.timeout(EXCHANGE_TIMEOUT_MS),
    });
  } catch {
    return { ok: false, reason: 'failed' };
  }

  if (res.status === 401) {
    await clearPendingWebSignIn();
    return { ok: false, reason: 'expired' };
  }
  if (!res.ok) return { ok: false, reason: 'failed' };

  const body = (await res.json().catch(() => null)) as { data?: AuthSession } | null;
  const token = body?.data?.token;
  if (typeof token?.accessToken !== 'string' || token.accessToken.length === 0) {
    return { ok: false, reason: 'failed' };
  }

  // Signing in as someone else on a profile that never signed out must not
  // inherit the previous account's cached preferences or interface language;
  // the worker reads this account's language once the session is stored.
  // Stamped first, so a read still in flight for the previous account is not kept.
  await markLocaleChanged();
  await chrome.storage.local.remove([PREFERENCES_KEY, PENDING_PREFERENCES_KEY, LOCALE_KEY]);
  await saveTokens(token.accessToken, token.refreshToken);
  await clearPendingWebSignIn();
  return { ok: true };
}
