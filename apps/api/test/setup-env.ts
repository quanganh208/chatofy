import { generateKeyPairSync } from 'node:crypto';

/**
 * Environment every e2e suite needs before AppModule is constructed.
 *
 * Runs via `setupFiles` — before the test framework and therefore before any
 * import of AppModule reaches `validateEnv`. AUTH_JWT_SECRET is required at
 * boot with no "auth off" fallback, so without this every suite that
 * instantiates AppModule would throw during module resolution.
 *
 * `??=` throughout: a real value in the ambient environment (a developer
 * pointing a suite at a live database, CI supplying its own secret) always
 * wins over these defaults.
 */

// Fixed, not random: an expired-token test signs with the app's own JwtService,
// so the value only has to be stable within a run and long enough to clear the
// schema's 32-character floor.
process.env.AUTH_JWT_SECRET ??= 'test-secret-not-for-any-real-deployment-01';

// Access tokens are signed EdDSA, as in a deployment with a key. Generated per
// run: nothing outside the process ever verifies these tokens. A suite that
// needs the HS256 path builds its own keyring.
if (!process.env.AUTH_JWT_PRIVATE_KEY) {
  process.env.AUTH_JWT_PRIVATE_KEY = generateKeyPairSync('ed25519')
    .privateKey.export({ format: 'der', type: 'pkcs8' })
    .toString('base64');
}

// Most suites mock every Prisma client outright and never open a connection; the
// URLs only have to be present and parse, because each service's client refuses
// to be built without its own.
for (const service of ['identity', 'workspace', 'billing', 'conference']) {
  process.env[`${service.toUpperCase()}_DATABASE_URL`] ??=
    `postgresql://test:test@localhost:5432/test?schema=${service}`;
}

// The refresh-token families. UNLIKE the two above this one has to point at a
// REAL, RUNNING Redis for the fast e2e suites: six of them log in for real
// through `test/utils/auth-fixture.ts`, and login mints a family — so this is
// no longer a URL that only has to parse.
//
//   docker compose up -d --wait redis
//
// CI supplies its own value from the service container on both e2e jobs.
process.env.REDIS_URL ??= 'redis://localhost:6379';

// Meetings always load, and the SFU client refuses to construct without both.
process.env.CLOUDFLARE_REALTIME_APP_ID ??= 'test-realtime-app-id';
process.env.CLOUDFLARE_REALTIME_APP_SECRET ??= 'test-realtime-app-secret';
