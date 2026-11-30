import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ConfigService } from '@nestjs/config';

import type { Env } from '../src/libs/common/config/env.schema';
import { ConferencePrismaService } from '../src/services/conference/prisma/conference-prisma.service';

// What a split conference does with its own schema, against a real Postgres:
// the generated client qualifies every model query with the adapter's schema,
// so its rows land in `conference`, never in the monolith's `public`. The
// monolith side of the same client is covered by every conference db-e2e.
//
// The `conference` schema is built here from the `public` table, so the suite
// needs only the database every other db-e2e uses, and is dropped afterwards.

const DATABASE_URL = process.env.DATABASE_URL ?? '';
const config = {
  get: () => DATABASE_URL,
} as unknown as ConfigService<Env, true>;

describe('ConferencePrismaService in a split deployment (db-e2e)', () => {
  let monolith: ConferencePrismaService;
  let split: ConferencePrismaService;
  let savedUrl: string | undefined;
  const ownerId = `split-${randomUUID()}`;

  beforeAll(async () => {
    monolith = new ConferencePrismaService(config, 'monolith');
    await monolith.$executeRawUnsafe(
      'DROP SCHEMA IF EXISTS conference CASCADE',
    );
    await monolith.$executeRawUnsafe('CREATE SCHEMA conference');
    await monolith.$executeRawUnsafe(
      'CREATE TABLE conference."Conference" (LIKE public."Conference" INCLUDING ALL)',
    );

    savedUrl = process.env.CONFERENCE_DATABASE_URL;
    process.env.CONFERENCE_DATABASE_URL = DATABASE_URL;
    split = new ConferencePrismaService(config, null);
  });

  afterAll(async () => {
    if (savedUrl === undefined) delete process.env.CONFERENCE_DATABASE_URL;
    else process.env.CONFERENCE_DATABASE_URL = savedUrl;
    await split?.$disconnect();
    await monolith?.$executeRawUnsafe(
      'DROP SCHEMA IF EXISTS conference CASCADE',
    );
    await monolith?.$executeRawUnsafe(
      `DELETE FROM public."Conference" WHERE "ownerId" = '${ownerId}'`,
    );
    await monolith?.$disconnect();
  });

  it('writes into its own schema, not public', async () => {
    await split.conference.create({ data: { ownerId } });

    const [own] = await monolith.$queryRawUnsafe<{ n: bigint }[]>(
      `SELECT count(*) AS n FROM conference."Conference" WHERE "ownerId" = '${ownerId}'`,
    );
    const [shared] = await monolith.$queryRawUnsafe<{ n: bigint }[]>(
      `SELECT count(*) AS n FROM public."Conference" WHERE "ownerId" = '${ownerId}'`,
    );
    expect(Number(own?.n)).toBe(1);
    expect(Number(shared?.n)).toBe(0);
  });

  it('does not see the monolith rows', async () => {
    await monolith.conference.create({
      data: { ownerId, title: 'public row' },
    });

    const seen = await split.conference.findMany({ where: { ownerId } });
    expect(seen.map((row) => row.title)).toEqual([null]);
  });

  it('refuses to start without its own URL, rather than falling back', () => {
    delete process.env.CONFERENCE_DATABASE_URL;
    expect(() => new ConferencePrismaService(config, null)).toThrow(
      /CONFERENCE_DATABASE_URL must be set/,
    );
    process.env.CONFERENCE_DATABASE_URL = DATABASE_URL;
  });
});
