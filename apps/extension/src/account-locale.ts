import { asLocale, type Locale } from '@chatofy/i18n';
import { updateMeRequestSchema, userSchema } from '@chatofy/types';
import { getFreshAccessToken } from './access-token';
import { applyLocale, browserLocale } from './i18n';

/**
 * The account's interface language: where this machine keeps it, and how it is
 * asked of and written to the API.
 *
 * `locale` on `/auth/me` is the one web's language switcher writes, so this is
 * what makes "switch to Vietnamese" mean the same thing on both sides.
 *
 * ONE key in `chrome.storage.local` carries it ({@link LOCALE_KEY}), written only
 * from an `/auth/me` answer and cleared with the tokens, so signed out means the
 * browser's language. One key because the popup, the overlay, the tab pages and
 * the worker share no memory, and storage is the one thing they can all read
 * before they render: the worker has no `localStorage`, and a request on every
 * popup open is a popup that paints in one language and then another. The
 * offscreen document has no `chrome.storage` at all; the worker sends it the
 * language in `begin`, and a capture keeps the language it started in.
 *
 * Each context reads the key BEFORE it renders anything ({@link loadLocale}). A
 * change while something is open reloads the page, or remounts the overlay once no
 * capture is showing — never a live re-render, because a string already formatted
 * into state would stay in the old language beside the new. One flash is
 * accepted: a popup opened after the language changed on web paints the cached
 * value, then reloads when its verify reads the new one.
 *
 * `access-token.ts` imports this to keep what its verify reads, and this imports
 * it back for the token renewal. Both uses are inside functions, so the cycle is
 * resolved before either runs.
 *
 * Requests are authenticated with {@link getFreshAccessToken}, like the AI Context
 * list: an access token lives fifteen minutes, and the settings page is left open
 * longer. Bounded at five seconds, as the token refresh is, so a hung API leaves
 * the picker answering a failure rather than waiting forever.
 */

/** Where the account's interface language is kept while signed in. */
export const LOCALE_KEY = 'chatofy.locale';

const TIMEOUT_MS = 5000;

/** A stored value as a locale, or `null` for anything this build does not ship. */
function storedLocaleOf(value: unknown): Locale | null {
  return typeof value === 'string' ? (asLocale(value) ?? null) : null;
}

/**
 * Apply the account's language, or the browser's while there is none, and answer
 * which. A failed read is the browser's language: a page in the wrong language is
 * recoverable, a page that never renders is not.
 */
export async function loadLocale(): Promise<Locale> {
  let stored: Locale | null = null;
  try {
    stored = storedLocaleOf((await chrome.storage.local.get(LOCALE_KEY))[LOCALE_KEY]);
  } catch (error) {
    console.warn('[chatofy] could not read the interface language', error);
  }
  const next = stored ?? browserLocale();
  applyLocale(next);
  return next;
}

/**
 * Call `listener` with the language now in force whenever a write changes which
 * language that is. Returns the unsubscribe.
 *
 * Compared old value against new, each read as {@link loadLocale} would, so a
 * verify re-caching the same value fires nothing, and neither does a sign-out on a
 * browser already in the account's language. Not compared against the language
 * this context speaks: a context that defers a change (the overlay mid-call) has
 * to hear the write that changes it back, too.
 */
export function followLocale(listener: (next: Locale) => void): () => void {
  const effective = (value: unknown) => storedLocaleOf(value) ?? browserLocale();
  const onChanged = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    const change = changes[LOCALE_KEY];
    if (area !== 'local' || change === undefined) return;
    const next = effective(change.newValue);
    if (next !== effective(change.oldValue)) listener(next);
  };
  chrome.storage.onChanged.addListener(onChanged);
  return () => chrome.storage.onChanged.removeListener(onChanged);
}

/**
 * Keep what `/auth/me` said the account's language is.
 *
 * A value this build does not ship removes the key rather than keeping an older
 * one: the account moved away from it, and the browser's language is a better
 * guess than a language the reader just left.
 */
export async function cacheAccountLocale(value: unknown): Promise<void> {
  const next = storedLocaleOf(value);
  if (next === null) await chrome.storage.local.remove(LOCALE_KEY);
  else await chrome.storage.local.set({ [LOCALE_KEY]: next });
}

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
  const token = await getFreshAccessToken(apiBaseUrl);
  if (token === null) return null;
  try {
    const res = await fetch(`${apiBaseUrl}/auth/me`, {
      headers: { authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const user = await userOf(res);
    if (user === null) return null;
    await cacheAccountLocale(user.locale);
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
  const token = await getFreshAccessToken(apiBaseUrl);
  if (token === null) return false;
  try {
    const res = await fetch(`${apiBaseUrl}/auth/me`, {
      method: 'PATCH',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify(body.data),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return false;
    // The answer is the row as written; a body that cannot be read still means
    // the write landed, and it wrote what was asked.
    await cacheAccountLocale((await userOf(res))?.locale ?? body.data.locale);
    return true;
  } catch (error) {
    console.warn('[chatofy] could not change the account language', error);
    return false;
  }
}
