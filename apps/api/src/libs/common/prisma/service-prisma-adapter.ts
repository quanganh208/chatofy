import { PrismaPg } from '@prisma/adapter-pg';

import { POOL_SIZE } from './pool-budget';
import { type DatabaseService, serviceDatabase } from './service-database';

/**
 * Each service's search_path, exactly as
 * deploy/db-split/01-roles-and-schemas.sql sets it on the role. Only workspace
 * reaches into `public`, for pg_trgm; for the others a table missing from their
 * own schema must fail, not fall through to another.
 */
export const SPLIT_SEARCH_PATH: Record<DatabaseService, string> = {
  identity: 'identity',
  workspace: 'workspace, public',
  billing: 'billing',
  conference: 'conference',
};

/**
 * The driver adapter a service's own Prisma client is built on: its database
 * and schema (see `serviceDatabase`), and its fixed pool size.
 *
 * The schema goes to the adapter rather than the role's search_path: the
 * generated client qualifies every model query with it (`"public"."X"` by
 * default), so search_path alone would leave a service reading `public`.
 *
 * Raw SQL is not qualified, though, so the connection also sets its own
 * search_path to the service's schema first. It does not rely on the role's
 * default from the bootstrap script: a role or URL that missed it (a dev
 * superuser, say) would send an unqualified `"User"` to `public` without any
 * error.
 */
export function servicePrismaAdapter(
  service: DatabaseService,
  env: NodeJS.ProcessEnv = process.env,
): PrismaPg {
  const db = serviceDatabase(service, env);
  // pg lets the URL's own parameters win over the config, so a URL carrying
  // `options` would silently drop the search_path set here.
  if (new URL(db.connectionString).searchParams.has('options')) {
    throw new Error(
      `${service}'s database URL must not set options: its search_path is fixed`,
    );
  }
  return new PrismaPg(
    {
      connectionString: db.connectionString,
      max: POOL_SIZE[service],
      options: `-c search_path=${SPLIT_SEARCH_PATH[service].replace(' ', '')}`,
    },
    { schema: db.schema },
  );
}
