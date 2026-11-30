import type { KeyObject } from 'node:crypto';
import { compactVerify, decodeProtectedHeader } from 'jose';

/**
 * The key a token's `kid` names, or null when no key has that id. May throw
 * when the keys cannot be read at all (identity unreachable): that is an
 * outage, not a bad token, and the caller keeps it a 5xx.
 */
export type Ed25519KeyForKid = (
  kid: string,
) => KeyObject | null | Promise<KeyObject | null>;

/** The algorithm a token's header claims, read WITHOUT verifying anything. */
export function claimedAlg(token: string): unknown {
  return decodeProtectedHeader(token).alg;
}

/**
 * Verifies an EdDSA access token's signature and returns its payload.
 *
 * The header must say `EdDSA` and carry a `kid`, and the key is looked up
 * by that id among keys this service already trusts — never taken from the
 * token (`jwk`, `jku` and `x5u` headers are ignored). `compactVerify` is
 * pinned to EdDSA, so a header naming another algorithm cannot steer it.
 * Time claims are NOT checked here; see `checkAccessTokenClaims`.
 */
export async function verifyEdDsaSignature(
  token: string,
  keyForKid: Ed25519KeyForKid,
): Promise<unknown> {
  const header = decodeProtectedHeader(token);
  if (header.alg !== 'EdDSA') throw new Error('not an EdDSA token');
  if (typeof header.kid !== 'string' || header.kid.length === 0) {
    throw new Error('no kid');
  }
  const key = await keyForKid(header.kid);
  if (!key) throw new Error('unknown kid');
  const { payload } = await compactVerify(token, key, {
    algorithms: ['EdDSA'],
  });
  return JSON.parse(new TextDecoder().decode(payload)) as unknown;
}
