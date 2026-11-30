import { getToken } from 'next-auth/jwt';

/** The slice of `getToken` this needs, so a spec can pass the real one or a fake. */
type ReadToken = (params: {
  req: Request;
  secret: string;
  secureCookie: boolean;
}) => Promise<Record<string, unknown> | null>;

/**
 * The refresh token inside the session cookie a sign-in is about to replace.
 *
 * Auth.js hands the `jwt` callback a FRESH default token on a sign-in pass, not the
 * cookie that was there before, so the previous refresh token is invisible to it.
 * The request still carries that cookie, though, and this decodes it. Both cookie
 * names are tried because the `__Secure-` prefix depends on how the request reached
 * the app. Any failure reads as "there was none".
 */
export async function previousRefreshToken(
  req: Request | undefined,
  secret: string,
  read: ReadToken = getToken,
): Promise<string | undefined> {
  if (!req) return undefined;
  for (const secureCookie of [true, false]) {
    try {
      const token = await read({ req, secret, secureCookie });
      const refreshToken = token?.refreshToken;
      if (typeof refreshToken === 'string' && refreshToken.length > 0) return refreshToken;
    } catch {
      // An unreadable cookie is not a reason to fail a sign-in.
    }
  }
  return undefined;
}

/**
 * Ends the refresh family a sign-in pass is replacing, best-effort.
 *
 * Signing in over a live session — the extension's "confirm it's you" step does
 * exactly that — writes a new family into the cookie. The old one is then held by
 * nobody, yet stays valid in Redis for up to thirty days. Revoking it keeps one
 * browser to one family. Never throws: a revocation that fails must not fail the
 * sign-in it follows.
 */
export async function revokeReplacedFamily(
  previous: string | undefined,
  next: string | undefined,
  revoke: (refreshToken: string) => Promise<void>,
): Promise<void> {
  if (!previous || previous === next) return;
  try {
    await revoke(previous);
  } catch {
    // Deliberately swallowed; see above.
  }
}
