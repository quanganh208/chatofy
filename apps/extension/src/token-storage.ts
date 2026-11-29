/**
 * Where this machine's two credentials are kept.
 *
 * `chrome.storage.local`, never `sync`: a bearer credential is this machine's,
 * and carrying it to another one would sign someone in somewhere they never
 * asked to be. The rule matters more for the refresh half than it ever did for
 * the access half — a synced refresh token is a self-renewing credential copied
 * onto every browser the person has signed Chrome into, and it outlives the
 * access token by weeks. Kept out of `CaptureSettings` for the same reason —
 * that object is written back by `saveSettings` every time the popup changes a
 * dropdown, and a credential has no business riding along.
 *
 * Split from `access-token.ts` so the calls there read as what they ask the API
 * rather than as storage bookkeeping. These are the only places either key
 * is named, which is what makes "both keys, always together" checkable.
 */

import { LOCALE_KEY, markLocaleChanged } from './stored-locale';
import { PENDING_PREFERENCES_KEY, PREFERENCES_KEY } from './preferences-cache';

const ACCESS_KEY = 'chatofy.accessToken';
const REFRESH_KEY = 'chatofy.refreshToken';

/** Stored strings only. An empty one is treated as absent, never as a credential. */
async function read(key: string): Promise<string | null> {
  const stored = await chrome.storage.local.get(key);
  const value = stored[key];
  return typeof value === 'string' && value.length > 0 ? value : null;
}

export async function loadAccessToken(): Promise<string | null> {
  return read(ACCESS_KEY);
}

export async function loadRefreshToken(): Promise<string | null> {
  return read(REFRESH_KEY);
}

/**
 * Write what the API just answered with.
 *
 * A missing `refreshToken` leaves the stored one alone rather than clearing it.
 * The API's own token shape marks that field optional — a renewal of only the
 * access half is a response it is allowed to give — and reading "absent" as
 * "revoked" would strand a live session with nothing left to renew by.
 */
export async function saveTokens(accessToken: string, refreshToken?: string): Promise<void> {
  const written: Record<string, string> = { [ACCESS_KEY]: accessToken };
  if (refreshToken !== undefined) written[REFRESH_KEY] = refreshToken;
  await chrome.storage.local.set(written);
}

/**
 * Call `listener` when a session starts: an access token is written where none
 * was stored. Returns the unsubscribe.
 *
 * The web sign-in finishes in the worker while the popup may still be open, and
 * the popup has no other way to learn it is now signed in. Keyed on the
 * previous value being absent, not on any write: a refresh replaces a token
 * that is already there, so renewing a session is never read as starting one.
 */
export function onSessionStarted(listener: () => void): () => void {
  const onChanged = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    const change = changes[ACCESS_KEY];
    if (area !== 'local' || change === undefined) return;
    const { oldValue, newValue } = change;
    const had = typeof oldValue === 'string' && oldValue.length > 0;
    if (!had && typeof newValue === 'string' && newValue.length > 0) listener();
  };
  chrome.storage.onChanged.addListener(onChanged);
  return () => chrome.storage.onChanged.removeListener(onChanged);
}

/**
 * Call `listener` with whether a session is stored, each time that answer flips:
 * a sign-in writing the first token, or a sign-out or failed refresh clearing it.
 * Returns the unsubscribe.
 *
 * A refresh replacing one token with another is not a flip and is not reported,
 * so the worker does not re-render every meeting tab each time a session renews.
 */
export function onSignedInChanged(listener: (signedIn: boolean) => void): () => void {
  const present = (value: unknown) => typeof value === 'string' && value.length > 0;
  const onChanged = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    const change = changes[ACCESS_KEY];
    if (area !== 'local' || change === undefined) return;
    const now = present(change.newValue);
    if (now !== present(change.oldValue)) listener(now);
  };
  chrome.storage.onChanged.addListener(onChanged);
  return () => chrome.storage.onChanged.removeListener(onChanged);
}

/**
 * Both, in one call.
 *
 * Never one without the other: an access token left behind without its refresh
 * token cannot be renewed, and a refresh token left behind without its access
 * token is a credential nothing on this machine will ever spend or expire.
 */
export async function clearTokens(): Promise<void> {
  // The account's cached preferences go with the session they were fetched
  // under, so the next person to sign in on this profile never starts from
  // someone else's theme or languages. The interface language goes too, so
  // signed out means the browser's language. Stamped first, so an `/auth/me`
  // answer still in flight for this session cannot put it back.
  await markLocaleChanged();
  await chrome.storage.local.remove([
    ACCESS_KEY,
    REFRESH_KEY,
    PREFERENCES_KEY,
    PENDING_PREFERENCES_KEY,
    LOCALE_KEY,
  ]);
}
