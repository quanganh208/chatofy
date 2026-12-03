/**
 * Makes or checks AUTH_JWT_PRIVATE_KEY, the Ed25519 key identity signs access
 * tokens with. Run it with plain Node 26, which strips the types itself; never
 * through `pnpm exec`, whose errors go to stdout and would land in the file.
 *
 *   node apps/api/scripts/generate-jwt-keypair.mts >> <env file>
 *     Prints one env line, `AUTH_JWT_PRIVATE_KEY=<base64 PKCS8 DER>`, to
 *     stdout (after a newline, so appending to a file whose last line has no
 *     terminator cannot join onto it) and the key id to stderr. Redirect
 *     stdout straight into the env file; the key is never meant to pass
 *     through a terminal.
 *
 *   node apps/api/scripts/generate-jwt-keypair.mts --check <env file>
 *     Reads the AUTH_JWT_PRIVATE_KEY line from that file (or, with no file,
 *     from the environment), loads it exactly as the API does at boot (parse,
 *     Ed25519 check, sign-and-verify self-test) and prints only its key id.
 *     Run it against the real env file before recreating a container, so a
 *     bad line fails here and not at boot. Taking a path keeps the key out of
 *     shell history.
 */
import { generateKeyPairSync } from 'node:crypto';
import { readFileSync } from 'node:fs';

import { loadAccessTokenSigningKey } from '../src/libs/auth-guard/access-token-keys.ts';

/** The key from `KEY=value` lines; the last assignment wins, as in dotenv. */
function keyFromEnvFile(path: string): string | undefined {
  let value: string | undefined;
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const match = /^\s*(?:export\s+)?AUTH_JWT_PRIVATE_KEY\s*=\s*(.*)$/.exec(
      line,
    );
    if (match) value = match[1]?.trim().replace(/^(['"])(.*)\1$/, '$2');
  }
  return value;
}

const checkAt = process.argv.indexOf('--check');
if (checkAt !== -1) {
  const file = process.argv[checkAt + 1];
  const raw = file ? keyFromEnvFile(file) : process.env.AUTH_JWT_PRIVATE_KEY;
  if (!raw) {
    console.error(
      `AUTH_JWT_PRIVATE_KEY is not set${file ? ` in ${file}` : ''}`,
    );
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
  process.stdout.write(`\nAUTH_JWT_PRIVATE_KEY=${line}\n`);
  console.error(`generated Ed25519 key, kid ${kid}`);
}
