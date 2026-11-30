/**
 * Makes or checks AUTH_JWT_PRIVATE_KEY, the Ed25519 key identity signs access
 * tokens with.
 *
 *   tsx scripts/generate-jwt-keypair.mts
 *     Prints one env line, `AUTH_JWT_PRIVATE_KEY=<base64 PKCS8 DER>`, to
 *     stdout and the key id to stderr. Redirect stdout straight into the env
 *     file (`>> prod.env`); the key is never meant to pass through a terminal.
 *
 *   AUTH_JWT_PRIVATE_KEY=... tsx scripts/generate-jwt-keypair.mts --check
 *     Loads the key exactly as the API does at boot (parse, Ed25519 check,
 *     sign-and-verify self-test) and prints only its key id. Run it against
 *     the real env file before recreating a container, so a bad line fails
 *     here and not at boot.
 */
import { generateKeyPairSync } from 'node:crypto';

import { loadAccessTokenSigningKey } from '../src/libs/auth-guard/access-token-keys';

if (process.argv.includes('--check')) {
  const raw = process.env.AUTH_JWT_PRIVATE_KEY;
  if (!raw) {
    console.error('AUTH_JWT_PRIVATE_KEY is not set');
    process.exit(1);
  }
  try {
    console.log(`ok: kid ${loadAccessTokenSigningKey(raw).kid}`);
  } catch (err) {
    console.error(err instanceof Error ? err.message : 'unusable key');
    process.exit(1);
  }
} else {
  const { privateKey } = generateKeyPairSync('ed25519');
  const der = privateKey.export({ format: 'der', type: 'pkcs8' });
  const line = der.toString('base64');
  // Proven before it is printed: the same loader the API boots through.
  const { kid } = loadAccessTokenSigningKey(line);
  process.stdout.write(`AUTH_JWT_PRIVATE_KEY=${line}\n`);
  console.error(`generated Ed25519 key, kid ${kid}`);
}
