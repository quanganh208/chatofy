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

export function dropServiceSchema(service: DatabaseService): void {
  prisma(
    service,
    ['db', 'execute', '--stdin'],
    `DROP SCHEMA IF EXISTS "${service}" CASCADE`,
  );
}

/**
 * Builds the service's schema from scratch with its own migration chain, as a
 * new split environment would, so a split root under test reads the tables its
 * baseline actually creates rather than a copy of the monolith's.
 */
export function deployServiceSchema(service: DatabaseService): void {
  dropServiceSchema(service);
  prisma(service, ['migrate', 'deploy']);
}
