import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ConfigService } from '@nestjs/config';

import type { Env } from '../src/libs/common/config/env.schema';
import { isRetryableConflict } from '../src/libs/common/prisma/serialization-retry';
import { BillingPrismaService } from '../src/services/billing/prisma/billing-prisma.service';
import { ConferencePrismaService } from '../src/services/conference/prisma/conference-prisma.service';
import { IdentityPrismaService } from '../src/services/identity/prisma/identity-prisma.service';
import { UserAlreadyExistsError } from '../src/services/identity/users/interfaces/user-repository.interface';
import { PrismaUserRepository } from '../src/services/identity/users/repositories/prisma-user.repository';
import { WorkspacePrismaService } from '../src/services/workspace/prisma/workspace-prisma.service';

// The error handlers never use `instanceof`: they read `code` (and, for
// retries, `originalCode` down the `cause` chain) by shape, so they work for
// whichever Prisma client threw. This proves the shapes each service's own
// generated client actually throws against a real Postgres, so a client or
// adapter upgrade that moved a code would fail here rather than surface as a
// 500 or an unretried abort.

const DATABASE_URL = process.env.DATABASE_URL ?? '';
const config = {
  get: () => DATABASE_URL,
} as unknown as ConfigService<Env, true>;

/** The check every duplicate handler performs. */
const isUniqueViolation = (err: unknown) =>
  typeof err === 'object' &&
  err !== null &&
  (err as { code?: unknown }).code === 'P2002';

async function errorOf(run: () => Promise<unknown>): Promise<unknown> {
  try {
    await run();
  } catch (err) {
    return err;
  }
  throw new Error('expected the operation to fail');
}

/** Both callbacks reach the barrier before either goes on. */
function barrier(parties: number) {
  let waiting = 0;
  let release!: () => void;
  const open = new Promise<void>((resolve) => (release = resolve));
  return async () => {
    waiting += 1;
    if (waiting === parties) release();
    await open;
  };
}

describe('generated clients throw the shapes the error handlers read (db-e2e)', () => {
  const identity = new IdentityPrismaService(config, 'monolith');
  const workspace = new WorkspacePrismaService(config, 'monolith');
  const conference = new ConferencePrismaService(config, 'monolith');
  const billing = new BillingPrismaService(config, 'monolith');
  const run = randomUUID();
  const owner = `errors-${run}`;

  beforeAll(async () => {
    await Promise.all([
      identity.$connect(),
      workspace.$connect(),
      conference.$connect(),
      billing.$connect(),
    ]);
  });

  afterAll(async () => {
    await identity.user.deleteMany({ where: { email: { contains: run } } });
    await workspace.conversation.deleteMany({ where: { ownerId: owner } });
    await conference.conference.deleteMany({ where: { ownerId: owner } });
    await billing.webhookEvent.deleteMany({
      where: { eventId: { contains: run } },
    });
    await Promise.all([
      identity.$disconnect(),
      workspace.$disconnect(),
      conference.$disconnect(),
      billing.$disconnect(),
    ]);
  });

  describe('a duplicate key is P2002', () => {
    it('from identity', async () => {
      const email = `dup-${run}@db-e2e.example.com`;
      await identity.user.create({ data: { email } });
      const err = await errorOf(() =>
        identity.user.create({ data: { email } }),
      );
      expect(isUniqueViolation(err)).toBe(true);
    });

    // The user repository also has to tell WHICH unique column refused, from
    // the index name. `constraint.index` is the structured home of that name;
    // the repository reads the message text too, but must not depend on it.
    it('from identity, naming the index, so a Google duplicate stays one', async () => {
      const googleSub = `sub-${run}`;
      const users = new PrismaUserRepository(identity);
      await users.create({ email: `g1-${run}@db-e2e.example.com`, googleSub });

      const err = await errorOf(() =>
        identity.user.create({
          data: { email: `g2-${run}@db-e2e.example.com`, googleSub },
        }),
      );
      const cause = (
        err as {
          meta?: { driverAdapterError?: { cause?: { constraint?: unknown } } };
        }
      ).meta?.driverAdapterError?.cause;
      expect(cause?.constraint).toEqual({ index: 'User_googleSub_key' });

      const refused = await errorOf(() =>
        users.create({ email: `g3-${run}@db-e2e.example.com`, googleSub }),
      );
      expect(refused).toBeInstanceOf(UserAlreadyExistsError);
      expect((refused as UserAlreadyExistsError).field).toBe('googleSub');
    });

    it('from workspace', async () => {
      const data = () => ({
        ownerId: owner,
        clientId: `dup-${run}`,
        startedAt: new Date(),
        endedAt: new Date(),
        languages: ['en', 'vi'],
      });
      await workspace.conversation.create({ data: data() });
      const err = await errorOf(() =>
        workspace.conversation.create({ data: data() }),
      );
      expect(isUniqueViolation(err)).toBe(true);
    });

    it('from conference', async () => {
      const { id } = await conference.conference.create({
        data: { ownerId: owner },
      });
      const minutes = { conferenceId: id, status: 'ready', summary: '' };
      await conference.conferenceMinutes.create({ data: minutes });
      const err = await errorOf(() =>
        conference.conferenceMinutes.create({ data: minutes }),
      );
      expect(isUniqueViolation(err)).toBe(true);
    });

    it('from billing', async () => {
      const event = {
        provider: 'polar',
        eventId: `dup-${run}`,
        objectId: 'errors-test',
        type: 'order.paid',
        outcome: 'processing',
      };
      await billing.webhookEvent.create({ data: event });
      const err = await errorOf(() =>
        billing.webhookEvent.create({ data: event }),
      );
      expect(isUniqueViolation(err)).toBe(true);
    });
  });

  // Write skew: two Serializable transactions each read the same rows, then
  // each insert one. Postgres must abort one of them, and the abort must be
  // something `isRetryableConflict` re-runs. Today that is the commit-time
  // shape (`cause.originalCode` 40001); the statement-time `P2034` did not
  // occur in 120 probed pairs, and is covered by the same check's code list.
  describe('a serialization abort is retryable', () => {
    it('from workspace', async () => {
      const meet = barrier(2);
      const attempt = () =>
        workspace.$transaction(
          async (tx) => {
            await tx.conversation.count({ where: { ownerId: owner } });
            await meet();
            await tx.conversation.create({
              data: {
                ownerId: owner,
                clientId: randomUUID(),
                startedAt: new Date(),
                endedAt: new Date(),
                languages: ['en', 'vi'],
              },
            });
          },
          { isolationLevel: 'Serializable' },
        );
      const results = await Promise.allSettled([attempt(), attempt()]);
      const rejected = results.filter((r) => r.status === 'rejected');

      expect(rejected).toHaveLength(1);
      expect(isRetryableConflict(rejected[0]?.reason)).toBe(true);
    });

    it('from billing', async () => {
      const meet = barrier(2);
      const attempt = () =>
        billing.$transaction(
          async (tx) => {
            await tx.webhookEvent.count({
              where: { eventId: { startsWith: `skew-${run}` } },
            });
            await meet();
            await tx.webhookEvent.create({
              data: {
                provider: 'polar',
                eventId: `skew-${run}-${randomUUID()}`,
                objectId: 'errors-test',
                type: 'order.paid',
                outcome: 'processing',
              },
            });
          },
          { isolationLevel: 'Serializable' },
        );
      const results = await Promise.allSettled([attempt(), attempt()]);
      const rejected = results.filter((r) => r.status === 'rejected');

      expect(rejected).toHaveLength(1);
      expect(isRetryableConflict(rejected[0]?.reason)).toBe(true);
    });
  });
});
