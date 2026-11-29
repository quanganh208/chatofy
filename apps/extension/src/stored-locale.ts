import { asLocale, type Locale } from '@chatofy/i18n';
import { applyLocale, browserLocale } from './i18n';

/**
 * The account's interface language as this machine keeps it: one key in
 * `chrome.storage.local`, read by every context before it renders.
 *
 * A leaf on purpose. The content script, the popup and every tab page import
 * this before they paint, and none of them should pull the `/auth/me` request
 * code, or the token renewal behind it, into their bundle to do so. The requests
 * live in `account-locale.ts`; storage bookkeeping for the tokens lives in
 * `token-storage.ts`, which imports this to clear the key with the session.
 * Nothing here imports either, so there is no cycle to resolve.
 */

/** Where the account's interface language is kept while signed in. */
export const LOCALE_KEY = 'chatofy.locale';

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
 * When the language last changed on purpose: the reader chose one here, or the
 * session ended. Epoch ms.
 *
 * In storage rather than memory because the contexts that read `/auth/me` (the
 * popup's verify, the worker's sign-in read) are not the ones that write a
 * choice (Settings) or sign out (any of them), and they share nothing else.
 */
export const LOCALE_CHANGED_AT_KEY = 'chatofy.localeChangedAt';

/**
 * Keep what `/auth/me` said the account's language is.
 *
 * `readStartedAt` is when the request that answered it was sent. An answer to a
 * request sent before the last deliberate change is older than that change: the
 * language it carries was read before the reader picked another, or before the
 * session it belongs to ended. Keeping it would flip every open page back to the
 * old language, or leave a signed-out browser speaking the last account's. So
 * it is dropped, and the next read settles it.
 *
 * Without `readStartedAt` this IS the deliberate change — a choice the API just
 * accepted — and it is stamped so older reads in flight cannot undo it.
 *
 * A value this build does not ship removes the key rather than keeping an older
 * one: the account moved away from it, and the browser's language is a better
 * guess than a language the reader just left.
 */
export async function cacheAccountLocale(value: unknown, readStartedAt?: number): Promise<void> {
  if (readStartedAt !== undefined) {
    const changedAt = (await chrome.storage.local.get(LOCALE_CHANGED_AT_KEY))[
      LOCALE_CHANGED_AT_KEY
    ];
    // A stamp in the future is a clock corrected backwards since it was written;
    // honoured, it would drop every read until the clock caught up with it.
    if (typeof changedAt === 'number' && changedAt >= readStartedAt && changedAt <= Date.now()) {
      return;
    }
  } else {
    await markLocaleChanged();
  }
  const next = storedLocaleOf(value);
  if (next === null) await chrome.storage.local.remove(LOCALE_KEY);
  else await chrome.storage.local.set({ [LOCALE_KEY]: next });
}

/**
 * Stamp a deliberate change, BEFORE making it: a read checking between the two
 * would otherwise see the old stamp and land its stale answer after the change.
 */
export async function markLocaleChanged(): Promise<void> {
  await chrome.storage.local.set({ [LOCALE_CHANGED_AT_KEY]: Date.now() });
}
