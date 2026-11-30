import { PrismaPg } from '@prisma/adapter-pg';

import { POOL_SIZE } from './pool-budget';
import {
  type DatabaseMode,
  type DatabaseService,
  serviceDatabase,
} from './service-database';

/**
 * The driver adapter a service's own Prisma client is built on: its database
 * and schema for the mode (see `serviceDatabase`), and its fixed pool size.
 *
 * The schema goes to the adapter rather than the role's search_path: the
 * generated client qualifies every model query with it (`"public"."X"` by
 * default), so search_path alone would leave a split service reading `public`.
 *
 * Raw SQL is not qualified, though, so a split connection also sets its own
 * search_path to the service's schema first. It does not rely on the role's
 * default from the bootstrap script: a role or URL that missed it would send an
 * unqualified `"User"` to `public` without any error. The monolith connection
 * is left exactly as it was.
 */
export function servicePrismaAdapter(
  service: DatabaseService,
  mode: DatabaseMode | null,
  monolithUrl: string,
): PrismaPg {
  const split = (mode ?? 'split') === 'split';
  const db = serviceDatabase(
    service,
    split ? 'split' : 'monolith',
    monolithUrl,
  );
  return new PrismaPg(
    {
      connectionString: db.connectionString,
      max: POOL_SIZE[service],
      ...(split ? { options: `-c search_path=${db.schema},public` } : {}),
    },
    { schema: db.schema },
  );
}
