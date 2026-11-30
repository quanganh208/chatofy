import type { AuthClaims } from './auth-adapter.interface';

/**
 * Proves a token's signature and returns its payload, checking NOTHING about
 * time: expiry and age are `checkAccessTokenClaims`'s job, for every
 * algorithm alike, so the rules cannot differ between the two during the
 * HS256-to-EdDSA window. Throws on any signature, header or format problem.
 */
export interface AccessTokenSignatureVerifier {
  verifySignature(token: string): Promise<unknown>;
}

export interface AccessTokenClaimOptions {
  /** Skip `exp`, but refuse a token issued more than this many seconds ago. */
  expiredUpTo?: { maxAgeSeconds: number };
}

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

/**
 * The time and subject rules every access token must pass, as
 * `jsonwebtoken` applied them before EdDSA: expired once `now >= exp`, too
 * old once `now >= iat + maxAge`, both in whole seconds, no clock tolerance.
 *
 * An `iat` in the future is NOT refused: a refresh mints a token whose `iat`
 * is its session family's issue time, which can run a second ahead of the
 * clock (`session-refresh.service.ts`).
 *
 * Throws a plain Error; the caller collapses every failure to one 401.
 */
export function checkAccessTokenClaims(
  payload: unknown,
  options: AccessTokenClaimOptions,
  nowSeconds: number,
): AuthClaims {
  if (
    typeof payload !== 'object' ||
    payload === null ||
    Array.isArray(payload)
  ) {
    throw new Error('payload is not an object');
  }
  const claims = payload as Record<string, unknown>;
  if (typeof claims.sub !== 'string' || claims.sub.length === 0) {
    throw new Error('no subject');
  }
  if (!isFiniteNumber(claims.exp) || !isFiniteNumber(claims.iat)) {
    throw new Error('exp and iat are required');
  }
  if (claims.nbf !== undefined) {
    if (!isFiniteNumber(claims.nbf) || nowSeconds < claims.nbf) {
      throw new Error('not yet valid');
    }
  }
  if (options.expiredUpTo) {
    if (nowSeconds >= claims.iat + options.expiredUpTo.maxAgeSeconds) {
      throw new Error('too old');
    }
  } else if (nowSeconds >= claims.exp) {
    throw new Error('expired');
  }
  return claims as AuthClaims;
}
