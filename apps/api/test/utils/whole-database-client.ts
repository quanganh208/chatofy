import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';

/**
 * A client on every table, for the Postgres suites to seed rows and read back
 * what the app wrote, across services, without asking the app for one.
 *
 * The app holds no such client: each service's own reaches only its tables, and
 * a suite that seeds a user, a team and a ledger row in one place needs all of
 * them. This one is opened by the suite and closed by it, after the app
 * (`$disconnect` in `afterAll`), so it never counts toward the app's pool
 * budget and the app never depends on it.
 *
 * Connects on first query, on DATABASE_URL — the same database the app under
 * test uses, which `setup-env-db.ts` refuses to run without.
 */
export function openWholeDatabaseClient(): PrismaClient {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is not set; see test/setup-env-db.ts.');
  }
  return new PrismaClient({
    // The size the app's own whole-database client had while the suites
    // borrowed it, so a suite's concurrent seeding queues no differently.
    adapter: new PrismaPg({ connectionString, max: 20 }),
  });
}
