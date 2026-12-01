import { spawnSync } from 'node:child_process';
import path from 'node:path';

import {
  type DatabaseService,
  serviceDatabaseUrlKey,
} from '../../src/libs/common/prisma/service-database';

const API_ROOT = path.resolve(__dirname, '../..');

/**
 * `DATABASE_URL` pointed at one service's schema: what a split service gets as
 * its `<SVC>_DATABASE_URL`, here on the database every db-e2e shares.
 */
export function serviceSchemaUrl(service: DatabaseService): string {
  const url = new URL(process.env.DATABASE_URL ?? '');
  url.searchParams.set('schema', service);
  return url.toString();
}

/** Runs the Prisma CLI with the service's own config, as its deploy would. */
function prisma(service: DatabaseService, args: string[], input?: string) {
  const result = spawnSync(
    'pnpm',
    [
      'exec',
      'prisma',
      ...args,
      '--config',
      `prisma/${service}/prisma.config.ts`,
    ],
    {
      cwd: API_ROOT,
      encoding: 'utf8',
      // spawnSync blocks the event loop, so the hook timeout cannot cut a hung CLI.
      timeout: 120_000,
      input,
      env: {
        ...process.env,
        [serviceDatabaseUrlKey(service)]: serviceSchemaUrl(service),
      },
    },
  );
  if (result.status !== 0) {
    throw new Error(
      `prisma ${args.join(' ')} for ${service} failed:\n${result.stderr}`,
    );
  }
}

/**
 * pg_trgm in `public`, which workspace's trigram index needs and its chain
 * does not create: in a deployment the admin bootstrap
 * (deploy/db-split/01-roles-and-schemas.sql) does, since a service role
 * cannot. The suite connects as the database owner, so it creates it here.
 */
export function ensureTrigramExtension(): void {
  prisma(
    'workspace',
    ['db', 'execute', '--stdin'],
    'CREATE EXTENSION IF NOT EXISTS pg_trgm SCHEMA public',
  );
}

export function dropServiceSchema(service: DatabaseService): void {
  prisma(
    service,
    ['db', 'execute', '--stdin'],
    `DROP SCHEMA IF EXISTS "${service}" CASCADE`,
  );
}

/**
 * Builds the service's schema from scratch with its own migration chain, as a
 * new environment would, so the app under test reads the tables its chain
 * actually creates.
 */
export function deployServiceSchema(service: DatabaseService): void {
  dropServiceSchema(service);
  prisma(service, ['migrate', 'deploy']);
}
