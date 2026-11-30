import { describe, expect, it, vi } from 'vitest';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module';

// The env schema leaves DATABASE_URL optional, since a split service carries
// none; the monolith must still refuse to start without it. Blanked rather
// than deleted, in `vi.hoisted` so it lands before the imports above: a blank
// key is not refilled from the repo-root .env, and the schema reads it as
// absent.
vi.hoisted(() => {
  process.env.DATABASE_URL = '';
});

describe('the monolith without DATABASE_URL', () => {
  it('refuses to build, naming the key', async () => {
    await expect(
      Test.createTestingModule({ imports: [AppModule] }).compile(),
    ).rejects.toThrow(
      /DATABASE_URL must be set: the monolith reaches every service's data through it/,
    );
  });
});
