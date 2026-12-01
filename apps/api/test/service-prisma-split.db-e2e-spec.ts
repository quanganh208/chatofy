import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { BillingPrismaService } from '../src/services/billing/prisma/billing-prisma.service';
import { ConferencePrismaService } from '../src/services/conference/prisma/conference-prisma.service';
import { IdentityPrismaService } from '../src/services/identity/prisma/identity-prisma.service';
import { WorkspacePrismaService } from '../src/services/workspace/prisma/workspace-prisma.service';

// What a service's own client does with its own schema, against a real
// Postgres: the generated client qualifies every model query with the
// adapter's schema, so its rows land in `<service>`, never in `public`, and
// its unqualified raw SQL follows the connection's own search_path.
//
// The schemas are the ones the suite's global setup migrated with each
// service's own chain (test/global-setup-db.ts). The connecting role is the
// throwaway database's superuser, which has no per-schema search_path default,
// so only the connection setting can send raw SQL to the right schema.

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
  build: () => ServiceClient;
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
  build: () => new ConferencePrismaService(),
  create: (c, ownerId) =>
    asConference(c).conference.create({ data: { ownerId } }),
  countOwned: (c, ownerId) =>
    asConference(c).conference.count({ where: { ownerId } }),
};

const workspace: ServiceCase = {
  service: 'workspace',
  table: 'Conversation',
  column: 'ownerId',
  build: () => new WorkspacePrismaService(),
  create: (c, ownerId) =>
    asWorkspace(c).conversation.create({ data: conversation(ownerId) }),
  countOwned: (c, ownerId) =>
    asWorkspace(c).conversation.count({ where: { ownerId } }),
};

const identity: ServiceCase = {
  service: 'identity',
  table: 'User',
  column: 'email',
  build: () => new IdentityPrismaService(),
  create: (c, email) => asIdentity(c).user.create({ data: { email } }),
  countOwned: (c, email) => asIdentity(c).user.count({ where: { email } }),
};

const billing: ServiceCase = {
  service: 'billing',
  table: 'WebhookEvent',
  column: 'eventId',
  build: () => new BillingPrismaService(),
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
  '$service client on its own schema (db-e2e)',
  (svc) => {
    const key = `${svc.service.toUpperCase()}_DATABASE_URL`;
    let client: ServiceClient;
    const ownerId = `split-${randomUUID()}@db-e2e.example.com`;

    beforeAll(() => {
      client = svc.build();
    });

    afterAll(async () => {
      await client?.$executeRawUnsafe(
        `DELETE FROM ${svc.service}."${svc.table}" WHERE "${svc.column}" LIKE $1`,
        `%${ownerId}`,
      );
      await client?.$disconnect();
    });

    it('writes into its own schema, and public has no such table', async () => {
      await svc.create(client, ownerId);

      const [row] = await client.$queryRawUnsafe<
        { n: bigint; inPublic: string | null }[]
      >(
        `SELECT (SELECT count(*) FROM ${svc.service}."${svc.table}" WHERE "${svc.column}" = $1) AS n,
                to_regclass('public."${svc.table}"')::text AS "inPublic"`,
        ownerId,
      );
      expect(Number(row?.n)).toBe(1);
      expect(row?.inPublic).toBeNull();
      expect(await svc.countOwned(client, ownerId)).toBe(1);
    });

    it('sends unqualified raw SQL to its own schema', async () => {
      await svc.create(client, `raw-${ownerId}`);

      const [row] = await client.$queryRawUnsafe<{ n: bigint }[]>(
        `SELECT count(*) AS n FROM "${svc.table}" WHERE "${svc.column}" LIKE $1`,
        `%${ownerId}`,
      );
      expect(Number(row?.n)).toBe(2);
    });

    it('refuses to start without its own URL, rather than falling back', () => {
      const saved = process.env[key];
      delete process.env[key];
      try {
        expect(() => svc.build()).toThrow(new RegExp(`${key} must be set`));
      } finally {
        process.env[key] = saved;
      }
    });
  },
);

describe('workspace client: locked transactions (db-e2e)', () => {
  let client: WorkspacePrismaService;
  const ownerId = `split-tx-${randomUUID()}`;

  beforeAll(() => {
    client = new WorkspacePrismaService();
  });

  afterAll(async () => {
    await client?.conversation.deleteMany({ where: { ownerId } });
    await client?.$disconnect();
  });

  // The stores serialize per owner with a transaction-scoped advisory lock
  // taken through `$executeRaw`, under Serializable isolation. Two saves for
  // the same owner must both commit, one after the other, inside the schema.
  it('takes the advisory lock and commits into its own schema', async () => {
    const save = () =>
      client.$transaction(
        async (tx) => {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(42::int, hashtext(${ownerId}))`;
          return tx.conversation.create({ data: conversation(ownerId) });
        },
        { isolationLevel: 'Serializable' },
      );

    await Promise.all([save(), save()]);

    const [row] = await client.$queryRawUnsafe<{ n: bigint }[]>(
      'SELECT count(*) AS n FROM workspace."Conversation" WHERE "ownerId" = $1',
      ownerId,
    );
    expect(Number(row?.n)).toBe(2);
  });
});
