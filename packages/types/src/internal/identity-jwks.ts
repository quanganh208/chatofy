// GET /internal/identity/jwks — the public keys access tokens are signed with,
// so a service other than identity can verify a token without holding a secret.
import { z } from 'zod';

export const ed25519JwkSchema = z.object({
  kid: z.string().min(1),
  kty: z.literal('OKP'),
  crv: z.literal('Ed25519'),
  /** The public key, base64url. */
  x: z.string().min(1),
  alg: z.literal('EdDSA').optional(),
  use: z.literal('sig').optional(),
});
export type Ed25519Jwk = z.infer<typeof ed25519JwkSchema>;

export const identityJwksSchema = z.object({ keys: z.array(ed25519JwkSchema) });
export type IdentityJwks = z.infer<typeof identityJwksSchema>;
