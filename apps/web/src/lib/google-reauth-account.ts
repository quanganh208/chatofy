/**
 * The account the extension's "confirm it's you" step was opened for, kept across
 * the Google round trip.
 *
 * Google re-auth is not bound to that account: Google's chooser can return ANY
 * Google account, and a different one replaces the web session with a different
 * user. The connect page cannot stop that — the OAuth round trip has already
 * happened by the time it loads — but it can notice it: the step saves the email it
 * was confirming before leaving for Google, and the page compares it with whoever
 * is signed in on return. A mismatch is shown before anything is minted, so the
 * reader approves the new account knowingly with the ordinary Connect, which names it.
 *
 * sessionStorage, because the round trip stays in this tab. Read without side
 * effects (it runs during render), cleared when the reader presses Connect, and
 * ignored after 10 minutes, the life of the extension's verifier.
 */
const KEY = 'chatofy.googleReauthAccount';
const MAX_AGE_MS = 10 * 60 * 1000;

export function saveGoogleReauthAccount(challenge: string, email: string): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ challenge, email, savedAt: Date.now() }));
  } catch {
    // Storage refused: the page then shows no account-change notice, and the
    // confirm step still names the signed-in account.
  }
}

/**
 * The email saved for this challenge. Null when nothing was saved, it was for
 * another challenge, or it is older than 10 minutes.
 */
export function peekGoogleReauthAccount(challenge: string): string | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const entry: unknown = JSON.parse(raw);
    if (!entry || typeof entry !== 'object') return null;
    const { challenge: saved, email, savedAt } = entry as Record<string, unknown>;
    if (saved !== challenge || typeof email !== 'string') return null;
    if (typeof savedAt !== 'number' || Date.now() - savedAt > MAX_AGE_MS) return null;
    return email;
  } catch {
    return null;
  }
}

export function clearGoogleReauthAccount(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Nothing that could be read back.
  }
}
