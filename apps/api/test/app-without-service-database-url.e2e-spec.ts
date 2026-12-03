import { describe, expect, it, vi } from 'vitest';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module';

// Every service in `AppModule` reads its own `<SVC>_DATABASE_URL`, and none
// falls back to another's. Blanked rather than deleted, in `vi.hoisted` so it
// lands before the imports above: a blank key is not refilled from the
// repo-root .env.
vi.hoisted(() => {
  process.env.CONFERENCE_DATABASE_URL = '';
});

describe('the composed app without one service database URL', () => {
  it('refuses to build, naming the key', async () => {
    await expect(
      Test.createTestingModule({ imports: [AppModule] }).compile(),
    ).rejects.toThrow(
      /CONFERENCE_DATABASE_URL must be set: conference reaches its data only through it/,
    );
  });
});
