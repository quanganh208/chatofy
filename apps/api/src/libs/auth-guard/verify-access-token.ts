import {
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';

import type { AuthClaims } from './auth-adapter.interface';
import {
  checkAccessTokenClaims,
  type AccessTokenSignatureVerifier,
} from './access-token-claims';
import { isAccessTokenRevoked } from './password-change-revocation';

/** The two facts about a user that can revoke a live access token. */
export interface TokenRevocationState {
  passwordChangedAt: Date | null;
  /** When every session was ended at once; see `isRevokedBySessionsRevoke`. */
  sessionsRevokedAt: Date | null;
}

/**
 * How the verifier reads a user's revocation state: identity reads its own
 * repository, any other service asks identity. `null` means the user is gone;
 * a THROWN read means the read failed, and must stay a fault.
 */
export type ReadRevocationState = (
  userId: string,
) => Promise<TokenRevocationState | null>;

export interface VerifyAccessTokenOptions {
  /**
   * Accept a token past its `exp`, but no older than `maxAgeSeconds` since it
   * was issued, checking signature, subject and revocation as always. For a
   * live connection's own lease, whose upgrade token outlives the access TTL
   * by design; never for a request a user just made. The age bound keeps an
   * old token, replayed by a compromised caller, from opening leases forever.
   */
  expiredUpTo?: { maxAgeSeconds: number };
}

/**
 * Rejects anything that is not a live, correctly signed, unrevoked token.
 * Every service verifies through here, so the rule cannot drift between them.
 *
 * Signature, header, expiry and malformed input all arrive as a throw from
 * the signature check or the claim check, and all mean the same thing to a
 * caller — no identity — so they collapse into one UnauthorizedException
 * rather than telling an attacker which they hit.
 *
 * THIS IS A REVOCATION PATH. It costs one revocation-state read per
 * authenticated request and per socket upgrade, and it buys two things: a
 * deleted user's token stops working, and a token issued before a password
 * change stops working.
 */
export async function verifyAccessToken(
  signatures: AccessTokenSignatureVerifier,
  token: string,
  readState: ReadRevocationState,
  options: VerifyAccessTokenOptions = {},
): Promise<AuthClaims> {
  let claims: AuthClaims;
  try {
    const payload = await signatures.verifySignature(token);
    claims = checkAccessTokenClaims(
      payload,
      options,
      Math.floor(Date.now() / 1000),
    );
  } catch (err) {
    // The one failure that is not the token's: the keys could not be read
    // (identity's JWKS unreachable). Same reasoning as the state read below —
    // a 401 here would sign every user out over an outage.
    if (err instanceof ServiceUnavailableException) throw err;
    throw new UnauthorizedException('Invalid token');
  }

  // The state read sits OUTSIDE that catch, deliberately.
  //
  // Collapsing everything into 401 is right for the three CRYPTOGRAPHIC
  // failures above and wrong for an infrastructure one. An unreachable
  // database or identity service would otherwise answer every request and
  // every upgrade with 401 — and `use-auth-recovery.ts` on the web reads a 401
  // from GET /auth/me as proof the session is gone and calls `signOut()`. A
  // thirty-second blip would forcibly sign out every active user across web,
  // extension and mobile. A thrown read must stay a 5xx.
  //
  // So the two failure modes are told apart explicitly: a NULL state is a user
  // who is gone (401); a THROWN read is a fault (propagated).
  const state = await readState(claims.sub);
  if (!state) throw new UnauthorizedException('Invalid token');

  // The rounding, the fail-closed handling of a missing `iat`, and WHY both
  // are shaped that way live in `isRevokedByPasswordChange`. Shared with
  // `SessionRefreshService`, which applies the same rule to a refresh
  // family's `issuedAt`. Two copies of this comparison drifting apart is a
  // silent revocation hole.
  if (isAccessTokenRevoked(claims.iat, state)) {
    throw new UnauthorizedException('Invalid token');
  }

  return claims;
}
