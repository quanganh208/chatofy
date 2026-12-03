import type { Locale } from '@chatofy/i18n';
import { updateMeRequestSchema, userSchema } from '@chatofy/types';
import { isUnauthorizedResponse, withUsableAccessToken } from './access-token';
import { cacheAccountLocale } from './stored-locale';

/**
 * The account's interface language: where this machine keeps it, and how it is
 * asked of and written to the API.
 *
 * `locale` on `/auth/me` is the one web's language switcher writes, so this is
 * what makes "switch to Vietnamese" mean the same thing on both sides.
 *
 * ONE key in `chrome.storage.local` carries it (`stored-locale.ts`), written only
 * from an `/auth/me` answer and cleared with the tokens, so signed out means the
 * browser's language. One key because the popup, the overlay, the tab pages and
 * the worker share no memory, and storage is the one thing they can all read
 * before they render: the worker has no `localStorage`, and a request on every
 * popup open is a popup that paints in one language and then another. The
 * offscreen document has no `chrome.storage` at all; the worker sends it the
 * language in `begin`, and a capture keeps the language it started in.
 *
 * Each context reads the key BEFORE it renders anything (`loadLocale`). A
 * change while something is open reloads the page, or remounts the overlay once no
 * capture is showing — never a live re-render, because a string already formatted
 * into state would stay in the old language beside the new. One flash is
 * accepted: a popup opened after the language changed on web paints the cached
 * value, then reloads when its verify reads the new one.
 *
 * Requests are authenticated with {@link withUsableAccessToken}, like the AI Context
 * list: an access token lives fifteen minutes, and the settings page is left open
 * longer. Bounded at five seconds, as the token refresh is, so a hung API leaves
 * the picker answering a failure rather than waiting forever.
 */

const TIMEOUT_MS = 5000;

/** The `User` an `/auth/me` answer carries, or `null` for anything unreadable. */
async function userOf(res: Response) {
  const body = (await res.json().catch(() => null)) as { data?: unknown } | null;
  const parsed = userSchema.safeParse(body?.data);
  return parsed.success ? parsed.data : null;
}

/**
 * Read the account's language and keep it. Answers what was kept, or `null` when
 * nothing could be read — signed out, unreachable, or a body that does not parse —
 * in which case the cached value is left as it was.
 */
export async function fetchAccountLocale(apiBaseUrl: string): Promise<string | null> {
  // When the request that answered went out: a read sent before the language
  // last changed here is dropped (`cacheAccountLocale`).
  let readStartedAt = Date.now();
  try {
    const res = await withUsableAccessToken(
      apiBaseUrl,
      (token) => {
        readStartedAt = Date.now();
        return fetch(`${apiBaseUrl}/auth/me`, {
          headers: { authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
      },
      isUnauthorizedResponse,
    );
    if (res === null || !res.ok) return null;
    const user = await userOf(res);
    if (user === null) return null;
    await cacheAccountLocale(user.locale, readStartedAt);
    return user.locale;
  } catch (error) {
    console.warn('[chatofy] could not read the account language', error);
    return null;
  }
}

/**
 * Write the account's language, then keep what the API answered.
 *
 * Not optimistic: the key changes only on a 200, because every open page reloads
 * when it does, and a language the API refused would be flipped back by the next
 * `/auth/me` read. Answers whether the write landed.
 */
export async function saveAccountLocale(apiBaseUrl: string, locale: Locale): Promise<boolean> {
  const body = updateMeRequestSchema.safeParse({ locale });
  if (!body.success) return false;
  try {
    const res = await withUsableAccessToken(
      apiBaseUrl,
      (token) =>
        fetch(`${apiBaseUrl}/auth/me`, {
          method: 'PATCH',
          headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
          body: JSON.stringify(body.data),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        }),
      isUnauthorizedResponse,
    );
    if (res === null || !res.ok) return false;
    // The answer is the row as written; a body that cannot be read still means
    // the write landed, and it wrote what was asked.
    await cacheAccountLocale((await userOf(res))?.locale ?? body.data.locale);
    return true;
  } catch (error) {
    console.warn('[chatofy] could not change the account language', error);
    return false;
  }
}
