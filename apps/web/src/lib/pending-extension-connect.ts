import { CONNECT_PATH, isCodeChallenge } from './extension-sign-in';
import { sameOriginPath } from './same-origin-path';

/**
 * An extension sign-in waiting on a brand-new account.
 *
 * Someone who opens `/extension/connect` without an account goes to `/login`, then
 * `/register`, and the `?next=` back to the connect page travels with them. It cannot
 * travel through the verification mail, because the API builds that link. So the
 * register form keeps the challenge here when it sends the mail, and `/verify-email`
 * reads it back to put the connect page into the sign-in that follows.
 *
 * localStorage, not sessionStorage, for the reason `pending-invite.ts` gives: the
 * verify link opens in a NEW tab. Ignored after 10 minutes, the life of the verifier
 * the extension holds for this challenge, and cleared when the connect page reaches
 * its confirm screen. A leftover entry is useless to anyone else: the challenge only
 * pairs with a verifier that never left the extension.
 */
const PENDING_EXTENSION_CONNECT_KEY = 'chatofy.pendingExtensionConnect';

const MAX_AGE_MS = 10 * 60 * 1000;

export function savePendingExtensionConnect(challenge: string): void {
  try {
    localStorage.setItem(
      PENDING_EXTENSION_CONNECT_KEY,
      JSON.stringify({ challenge, savedAt: Date.now() }),
    );
  } catch {
    // Storage refused: the extension can open the connect page again.
  }
}

/** The stored challenge, or null when absent, malformed or older than 10 minutes. */
export function readPendingExtensionConnect(): string | null {
  try {
    const raw = localStorage.getItem(PENDING_EXTENSION_CONNECT_KEY);
    if (!raw) return null;
    const entry: unknown = JSON.parse(raw);
    if (!entry || typeof entry !== 'object') return null;
    const { challenge, savedAt } = entry as Record<string, unknown>;
    if (typeof challenge !== 'string' || !isCodeChallenge(challenge)) return null;
    if (typeof savedAt !== 'number' || Date.now() - savedAt > MAX_AGE_MS) return null;
    return challenge;
  } catch {
    return null;
  }
}

export function clearPendingExtensionConnect(): void {
  try {
    localStorage.removeItem(PENDING_EXTENSION_CONNECT_KEY);
  } catch {
    // Nothing that could be read back.
  }
}

/**
 * The challenge a `?next=` carries when it returns to the connect page, else null.
 *
 * Read through `sameOriginPath` first, so only a path this origin would actually
 * navigate to counts.
 */
export function challengeFromNext(next: string | null | undefined): string | null {
  if (!next) return null;
  const url = new URL(sameOriginPath(next), 'https://origin.invalid');
  if (url.pathname !== CONNECT_PATH) return null;
  const challenge = url.searchParams.get('challenge');
  return isCodeChallenge(challenge) ? challenge : null;
}
