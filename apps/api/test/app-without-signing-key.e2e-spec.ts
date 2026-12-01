import { describe, expect, it, vi } from 'vitest';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module';
import { withDatabaseStubs } from './utils/database-client-stubs';

// Access tokens are signed EdDSA only, so a process that signs them — the
// composed app here, the split identity service in a cluster — has nothing to
// fall back to without the Ed25519 key. The env schema leaves the key
// optional, since a split service that only verifies carries none; the
// keyring must refuse instead. Blanked rather than deleted, in `vi.hoisted`
// so it lands before the imports above: a blank key is not refilled from the
// repo-root .env, and the schema reads it as absent.
vi.hoisted(() => {
  process.env.AUTH_JWT_PRIVATE_KEY = '';
});

describe('the composed app without AUTH_JWT_PRIVATE_KEY', () => {
  it('refuses to build, naming the key', async () => {
    await expect(
      withDatabaseStubs(
        Test.createTestingModule({ imports: [AppModule] }),
      ).compile(),
    ).rejects.toThrow(/AUTH_JWT_PRIVATE_KEY must be set/);
  });
});
