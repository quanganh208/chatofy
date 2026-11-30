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
 */
export function servicePrismaAdapter(
  service: DatabaseService,
  mode: DatabaseMode | null,
  monolithUrl: string,
): PrismaPg {
  const db = serviceDatabase(service, mode ?? 'split', monolithUrl);
  return new PrismaPg(
    { connectionString: db.connectionString, max: POOL_SIZE[service] },
    { schema: db.schema },
  );
}
