import { DATABASE_SERVICES } from '../src/libs/common/prisma/service-database';
import {
  deployServiceSchema,
  ensureTrigramExtension,
} from './utils/service-schema';

/**
 * Once per database-backed run, before any suite: each service's schema
 * rebuilt from scratch by its own migration chain, on the throwaway database
 * DATABASE_URL names. Every suite then shares these four schemas, as the
 * composed app and the split roots both read them.
 *
 * `setup-env-db.ts` explains the missing-URL failure per suite; this runs
 * first, so it refuses here too rather than migrating nothing.
 */
export default function setup(): void {
  if (!process.env.DATABASE_URL) {
    throw new Error(
      'The database-backed e2e suite needs DATABASE_URL; see test/setup-env-db.ts.',
    );
  }
  ensureTrigramExtension();
  for (const service of DATABASE_SERVICES) deployServiceSchema(service);
}
