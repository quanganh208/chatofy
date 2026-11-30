import {
  createHash,
  createPrivateKey,
  createPublicKey,
  sign,
  verify,
  type KeyObject,
} from 'node:crypto';
import type { Ed25519Jwk } from '@chatofy/types/internal';

/**
 * The Ed25519 key identity signs access tokens with. Only identity holds the
 * private half; every other service verifies with the public half, which it
 * reads from identity's JWKS.
 */
export interface AccessTokenSigningKey {
  privateKey: KeyObject;
  publicKey: KeyObject;
  /** RFC 7638 thumbprint of the public key, carried in every token's header. */
  kid: string;
  /** The public key as identity publishes it. */
  jwk: Ed25519Jwk;
}

/**
 * Reads `AUTH_JWT_PRIVATE_KEY`. The documented form is one line of base64
 * PKCS8 DER (what `scripts/generate-jwt-keypair.mts` prints), because an env
 * file has no portable way to carry a newline; a PEM is accepted too, with
 * real or `\n`-escaped line breaks.
 *
 * Throws without echoing the value: the message names the key, never it.
 */
function parseEd25519PrivateKey(raw: string): KeyObject {
  const value = raw.trim();
  let key: KeyObject;
  try {
    key = value.includes('-----BEGIN')
      ? createPrivateKey(value.replace(/\\n/g, '\n'))
      : createPrivateKey({
          key: Buffer.from(value, 'base64'),
          format: 'der',
          type: 'pkcs8',
        });
  } catch {
    throw new Error('AUTH_JWT_PRIVATE_KEY is not a readable private key');
  }
  if (key.asymmetricKeyType !== 'ed25519') {
    throw new Error('AUTH_JWT_PRIVATE_KEY must be an Ed25519 key');
  }
  return key;
}

/** The RFC 7638 thumbprint of an Ed25519 public key's JWK. */
export function ed25519Thumbprint(x: string): string {
  // Required members only, in lexicographic order, no whitespace.
  const canonical = JSON.stringify({ crv: 'Ed25519', kty: 'OKP', x });
  return createHash('sha256').update(canonical).digest('base64url');
}

/**
 * Builds the signing key and proves it once: a key that parses but cannot
 * sign and verify its own signature fails here, at boot, not at the first
 * login.
 */
export function loadAccessTokenSigningKey(raw: string): AccessTokenSigningKey {
  const privateKey = parseEd25519PrivateKey(raw);
  const publicKey = createPublicKey(privateKey);
  const probe = Buffer.from('chatofy access-token key self-test');
  if (!verify(null, probe, publicKey, sign(null, probe, privateKey))) {
    throw new Error(
      'AUTH_JWT_PRIVATE_KEY failed its sign-and-verify self-test',
    );
  }
  const x = publicKey.export({ format: 'jwk' }).x;
  if (typeof x !== 'string') {
    throw new Error('AUTH_JWT_PRIVATE_KEY has no exportable public key');
  }
  const kid = ed25519Thumbprint(x);
  return {
    privateKey,
    publicKey,
    kid,
    jwk: { kid, kty: 'OKP', crv: 'Ed25519', x, alg: 'EdDSA', use: 'sig' },
  };
}

/**
 * The public key a JWK names, or null when it is not a usable Ed25519 key.
 * A JWKS entry that does not import is skipped, never trusted half-way.
 */
export function importEd25519Jwk(jwk: Ed25519Jwk): KeyObject | null {
  if (Buffer.from(jwk.x, 'base64url').length !== 32) return null;
  if (ed25519Thumbprint(jwk.x) !== jwk.kid) return null;
  try {
    const key = createPublicKey({
      key: { kty: 'OKP', crv: 'Ed25519', x: jwk.x },
      format: 'jwk',
    });
    return key.asymmetricKeyType === 'ed25519' ? key : null;
  } catch {
    return null;
  }
}

export const ACCESS_TOKEN_SIGN_ALGS = ['EdDSA', 'HS256'] as const;
export type AccessTokenSignAlg = (typeof ACCESS_TOKEN_SIGN_ALGS)[number];

/**
 * Which algorithm identity signs with. EdDSA once a key is configured, HS256
 * before; `AUTH_JWT_SIGN_ALG=HS256` with the key kept is the rollback, and it
 * still verifies the EdDSA tokens already out. EdDSA asked for without a key
 * cannot be honoured and stops the boot.
 */
export function resolveAccessTokenSignAlg(
  requested: AccessTokenSignAlg | undefined,
  key: AccessTokenSigningKey | null,
): AccessTokenSignAlg {
  if (requested === 'EdDSA' && !key) {
    throw new Error('AUTH_JWT_SIGN_ALG=EdDSA needs AUTH_JWT_PRIVATE_KEY');
  }
  return requested ?? (key ? 'EdDSA' : 'HS256');
}
