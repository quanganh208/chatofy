import { PrismaPg } from '@prisma/adapter-pg';

import {
  type DatabaseService,
  serviceDatabaseUrlKey,
} from '../../src/libs/common/prisma/service-database';
import {
  Prisma as BillingPrisma,
  PrismaClient as BillingClient,
} from '../../src/services/billing/generated/prisma/client';
import {
  Prisma as ConferencePrisma,
  PrismaClient as ConferenceClient,
} from '../../src/services/conference/generated/prisma/client';
import {
  Prisma as IdentityPrisma,
  PrismaClient as IdentityClient,
} from '../../src/services/identity/generated/prisma/client';
import {
  Prisma as WorkspacePrisma,
  PrismaClient as WorkspaceClient,
} from '../../src/services/workspace/generated/prisma/client';

/** A model's delegate on its client: `User` is `client.user`. */
type DelegateKey<Model extends string> = Uncapitalize<Model>;

type Delegates<Client, Model extends string> = Pick<
  Client,
  DelegateKey<Model> & keyof Client
>;

/**
 * Every model of the four services on one object, plus each service's own
 * client for raw SQL. Raw SQL goes through `$clients.<svc>`, never a shared
 * method: it is not qualified by the client, so it runs on that client's
 * search_path and must name its schema or belong to it. There is no
 * `$transaction`: no transaction can span two clients.
 */
export type WholeDatabaseClient = Delegates<
  IdentityClient,
  IdentityPrisma.ModelName
> &
  Delegates<WorkspaceClient, WorkspacePrisma.ModelName> &
  Delegates<BillingClient, BillingPrisma.ModelName> &
  Delegates<ConferenceClient, ConferencePrisma.ModelName> & {
    $clients: {
      identity: IdentityClient;
      workspace: WorkspaceClient;
      billing: BillingClient;
      conference: ConferenceClient;
    };
    $disconnect(): Promise<void>;
  };

/** Small: the suite seeds and reads back, it does not load the server. */
const SEED_POOL_SIZE = 5;

function adapter(service: DatabaseService): PrismaPg {
  const key = serviceDatabaseUrlKey(service);
  const connectionString = process.env[key];
  if (!connectionString) {
    throw new Error(`${key} is not set; see test/setup-env-db.ts.`);
  }
  return new PrismaPg(
    {
      connectionString,
      max: SEED_POOL_SIZE,
      options: `-c search_path=${service}`,
    },
    { schema: service },
  );
}

function lowerFirst<Model extends string>(name: Model): DelegateKey<Model> {
  return (name.charAt(0).toLowerCase() + name.slice(1)) as DelegateKey<Model>;
}

/**
 * Copies each model's delegate off its client by name. Prisma's delegates are
 * getters on the client, not own enumerable properties, so a spread would
 * copy none of them.
 */
function delegatesOf<Client extends object, Model extends string>(
  client: Client,
  models: Record<string, Model>,
): Delegates<Client, Model> {
  const out: Record<string, unknown> = {};
  for (const model of Object.values(models)) {
    const key = lowerFirst(model);
    out[key] = (client as Record<string, unknown>)[key];
  }
  // Built key by key from the generated `ModelName` list, which is exactly the
  // set the type names; the compiler cannot follow the loop.
  return out as Delegates<Client, Model>;
}

/**
 * A client on every service's tables, for the Postgres suites to seed rows
 * and read back what the app wrote, across services, without asking the app
 * for one.
 *
 * The app holds no such client: each service's own reaches only its tables,
 * and a suite that seeds a user, a team and a ledger row in one place needs
 * all of them. This one is opened by the suite and closed by it, after the
 * app (`$disconnect` in `afterAll`), so it never counts toward the app's pool
 * budget and the app never depends on it.
 *
 * Connects on first query, on each service's `<SVC>_DATABASE_URL` — the same
 * schemas the app under test uses (test/setup-env-db.ts).
 */
export function openWholeDatabaseClient(): WholeDatabaseClient {
  const identity = new IdentityClient({ adapter: adapter('identity') });
  const workspace = new WorkspaceClient({ adapter: adapter('workspace') });
  const billing = new BillingClient({ adapter: adapter('billing') });
  const conference = new ConferenceClient({ adapter: adapter('conference') });
  return {
    ...delegatesOf(identity, IdentityPrisma.ModelName),
    ...delegatesOf(workspace, WorkspacePrisma.ModelName),
    ...delegatesOf(billing, BillingPrisma.ModelName),
    ...delegatesOf(conference, ConferencePrisma.ModelName),
    $clients: { identity, workspace, billing, conference },
    async $disconnect() {
      await Promise.all([
        identity.$disconnect(),
        workspace.$disconnect(),
        billing.$disconnect(),
        conference.$disconnect(),
      ]);
    },
  };
}
