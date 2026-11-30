import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ConfigService } from '@nestjs/config';

import type { Env } from '../src/libs/common/config/env.schema';
import type { DatabaseMode } from '../src/libs/common/prisma/service-database';
import { BillingPrismaService } from '../src/services/billing/prisma/billing-prisma.service';
import { ConferencePrismaService } from '../src/services/conference/prisma/conference-prisma.service';
import { IdentityPrismaService } from '../src/services/identity/prisma/identity-prisma.service';
import { WorkspacePrismaService } from '../src/services/workspace/prisma/workspace-prisma.service';

// What a split service does with its own schema, against a real Postgres: the
// generated client qualifies every model query with the adapter's schema, so
// its rows land in `<service>`, never in the monolith's `public`. The monolith
// side of the same clients is covered by every other db-e2e.
//
// Each schema is built here from the `public` table, so the suite needs only
// the database every other db-e2e uses, and is dropped afterwards.

const DATABASE_URL = process.env.DATABASE_URL ?? '';
const config = {
  get: () => DATABASE_URL,
} as unknown as ConfigService<Env, true>;

type ServiceClient =
  | ConferencePrismaService
  | WorkspacePrismaService
  | IdentityPrismaService
  | BillingPrismaService;

interface ServiceCase {
  service: 'conference' | 'workspace' | 'identity' | 'billing';
  table: string;
  /** The column each case's rows are told apart by. */
  column: string;
  build: (mode: DatabaseMode | null) => ServiceClient;
  create: (client: ServiceClient, owner: string) => Promise<unknown>;
  countOwned: (client: ServiceClient, owner: string) => Promise<number>;
}

const asConference = (c: ServiceClient) => c as ConferencePrismaService;
const asWorkspace = (c: ServiceClient) => c as WorkspacePrismaService;
const asIdentity = (c: ServiceClient) => c as IdentityPrismaService;
const asBilling = (c: ServiceClient) => c as BillingPrismaService;

/** `languages` is NOT NULL with no default; the stores always set it. */
const conversation = (ownerId: string) => ({
  ownerId,
  clientId: randomUUID(),
  startedAt: new Date(),
  endedAt: new Date(),
  languages: ['en', 'vi'],
});

const conference: ServiceCase = {
  service: 'conference',
  table: 'Conference',
  column: 'ownerId',
  build: (mode) => new ConferencePrismaService(config, mode),
  create: (c, ownerId) =>
    asConference(c).conference.create({ data: { ownerId } }),
  countOwned: (c, ownerId) =>
    asConference(c).conference.count({ where: { ownerId } }),
};

const workspace: ServiceCase = {
  service: 'workspace',
  table: 'Conversation',
  column: 'ownerId',
  build: (mode) => new WorkspacePrismaService(config, mode),
  create: (c, ownerId) =>
    asWorkspace(c).conversation.create({ data: conversation(ownerId) }),
  countOwned: (c, ownerId) =>
    asWorkspace(c).conversation.count({ where: { ownerId } }),
};

const identity: ServiceCase = {
  service: 'identity',
  table: 'User',
  column: 'email',
  build: (mode) => new IdentityPrismaService(config, mode),
  create: (c, email) => asIdentity(c).user.create({ data: { email } }),
  countOwned: (c, email) => asIdentity(c).user.count({ where: { email } }),
};

const billing: ServiceCase = {
  service: 'billing',
  table: 'WebhookEvent',
  column: 'eventId',
  build: (mode) => new BillingPrismaService(config, mode),
  create: (c, eventId) =>
    asBilling(c).webhookEvent.create({
      data: {
        provider: 'polar',
        eventId,
        objectId: 'split-test',
        type: 'order.paid',
        outcome: 'processing',
      },
    }),
  countOwned: (c, eventId) =>
    asBilling(c).webhookEvent.count({ where: { eventId } }),
};

describe.each([conference, workspace, identity, billing])(
  '$service client in a split deployment (db-e2e)',
  (svc) => {
    const key = `${svc.service.toUpperCase()}_DATABASE_URL`;
    let monolith: ServiceClient;
    let split: ServiceClient;
    let savedUrl: string | undefined;
    const ownerId = `split-${randomUUID()}@db-e2e.example.com`;

    const countIn = async (schema: string) => {
      const [row] = await monolith.$queryRawUnsafe<{ n: bigint }[]>(
        `SELECT count(*) AS n FROM ${schema}."${svc.table}" WHERE "${svc.column}" = $1`,
        ownerId,
      );
      return Number(row?.n);
    };

    beforeAll(async () => {
      monolith = svc.build('monolith');
      await monolith.$executeRawUnsafe(
        `DROP SCHEMA IF EXISTS ${svc.service} CASCADE`,
      );
      await monolith.$executeRawUnsafe(`CREATE SCHEMA ${svc.service}`);
      await monolith.$executeRawUnsafe(
        `CREATE TABLE ${svc.service}."${svc.table}" (LIKE public."${svc.table}" INCLUDING ALL)`,
      );

      savedUrl = process.env[key];
      process.env[key] = DATABASE_URL;
      split = svc.build(null);
    });

    afterAll(async () => {
      if (savedUrl === undefined) delete process.env[key];
      else process.env[key] = savedUrl;
      await split?.$disconnect();
      await monolith?.$executeRawUnsafe(
        `DROP SCHEMA IF EXISTS ${svc.service} CASCADE`,
      );
      await monolith?.$executeRawUnsafe(
        `DELETE FROM public."${svc.table}" WHERE "${svc.column}" = $1`,
        ownerId,
      );
      await monolith?.$disconnect();
    });

    it('writes into its own schema, not public', async () => {
      await svc.create(split, ownerId);

      expect(await countIn(svc.service)).toBe(1);
      expect(await countIn('public')).toBe(0);
    });

    it('does not see the monolith rows', async () => {
      await svc.create(monolith, ownerId);

      expect(await countIn('public')).toBe(1);
      expect(await svc.countOwned(split, ownerId)).toBe(1);
    });

    // Raw SQL is not qualified by the client; the split connection's own
    // search_path sends it to the service's schema. The connecting role here
    // has no such default, so only the connection setting can make this pass.
    it('sends unqualified raw SQL to its own schema', async () => {
      await svc.create(split, `raw-${ownerId}`);
      await svc.create(split, `raw2-${ownerId}`);

      const [row] = await split.$queryRawUnsafe<{ n: bigint }[]>(
        `SELECT count(*) AS n FROM "${svc.table}" WHERE "${svc.column}" LIKE $1`,
        `%${ownerId}`,
      );
      // 1 + 2 here in the service's schema; public holds just the monolith's 1.
      expect(Number(row?.n)).toBe(3);
    });

    it('refuses to start without its own URL, rather than falling back', () => {
      delete process.env[key];
      expect(() => svc.build(null)).toThrow(new RegExp(`${key} must be set`));
      process.env[key] = DATABASE_URL;
    });
  },
);

describe('workspace client in a split deployment: locked transactions (db-e2e)', () => {
  let monolith: WorkspacePrismaService;
  let split: WorkspacePrismaService;
  let savedUrl: string | undefined;
  const ownerId = `split-tx-${randomUUID()}`;

  beforeAll(async () => {
    monolith = new WorkspacePrismaService(config, 'monolith');
    await monolith.$executeRawUnsafe('DROP SCHEMA IF EXISTS workspace CASCADE');
    await monolith.$executeRawUnsafe('CREATE SCHEMA workspace');
    await monolith.$executeRawUnsafe(
      'CREATE TABLE workspace."Conversation" (LIKE public."Conversation" INCLUDING ALL)',
    );
    savedUrl = process.env.WORKSPACE_DATABASE_URL;
    process.env.WORKSPACE_DATABASE_URL = DATABASE_URL;
    split = new WorkspacePrismaService(config, null);
  });

  afterAll(async () => {
    if (savedUrl === undefined) delete process.env.WORKSPACE_DATABASE_URL;
    else process.env.WORKSPACE_DATABASE_URL = savedUrl;
    await split?.$disconnect();
    await monolith?.$executeRawUnsafe(
      'DROP SCHEMA IF EXISTS workspace CASCADE',
    );
    await monolith?.$disconnect();
  });

  // The stores serialize per owner with a transaction-scoped advisory lock
  // taken through `$executeRaw`, under Serializable isolation. Two saves for
  // the same owner must both commit, one after the other, inside the schema.
  it('takes the advisory lock and commits into its own schema', async () => {
    const save = () =>
      split.$transaction(
        async (tx) => {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(42::int, hashtext(${ownerId}))`;
          return tx.conversation.create({ data: conversation(ownerId) });
        },
        { isolationLevel: 'Serializable' },
      );

    await Promise.all([save(), save()]);

    expect(await split.conversation.count({ where: { ownerId } })).toBe(2);
    const [row] = await monolith.$queryRawUnsafe<{ n: bigint }[]>(
      'SELECT count(*) AS n FROM workspace."Conversation" WHERE "ownerId" = $1',
      ownerId,
    );
    expect(Number(row?.n)).toBe(2);
  });
});
