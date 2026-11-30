import { config } from 'dotenv';
import path from 'node:path';
import { defineConfig } from 'prisma/config';
import { PrismaPg } from '@prisma/adapter-pg';

// The Prisma CLI config for one service's own schema and migration chain, used
// as `prisma <cmd> --config prisma/<svc>/prisma.config.ts`.
//
// The URL is the service's own `<SVC>_DATABASE_URL`, with no fallback to
// DATABASE_URL: a missing value must stop the command, not migrate the
// monolith's `public` schema. It must carry `?schema=<svc>`, which is where
// Prisma looks for `_prisma_migrations`; the adapter is pinned to the same
// schema so the two cannot disagree.
//
// SHADOW_DATABASE_URL is the disposable database `migrate diff
// --from-migrations` replays a chain into. The service's schema is set on it
// here, or the replay lands in `public` and every table reads as missing. It
// must already have pg_trgm (the workspace trigram index), and should not be
// the monolith's shadow, whose reset drops `public` and the extension with it.

// The repo-root dev env, as ../prisma.config.ts loads it; real variables win.
config({ path: path.resolve(__dirname, '../../..', '.env'), quiet: true });

export type ServiceSchema = 'identity' | 'workspace' | 'billing' | 'conference';

export function serviceSchemaConfig(service: ServiceSchema) {
  const key = `${service.toUpperCase()}_DATABASE_URL`;
  const url = process.env[key];
  if (!url) throw new Error(`${key} is not set`);
  // Without it Prisma keeps its history in `public._prisma_migrations`, the
  // monolith chain's table: a run against the monolith URL would leave a
  // failed `0_init_<svc>` row there and block the next monolith deploy.
  // Exactly one: with a second `schema` parameter, which one wins would be
  // up to whichever parser reads the URL, Prisma's or the adapter's.
  const schemas = new URL(url).searchParams.getAll('schema');
  if (schemas.length !== 1 || schemas[0] !== service) {
    throw new Error(`${key} must carry exactly one ?schema=${service}`);
  }
  const shadow = process.env.SHADOW_DATABASE_URL
    ? new URL(process.env.SHADOW_DATABASE_URL)
    : null;
  shadow?.searchParams.set('schema', service);
  return defineConfig({
    schema: path.join(__dirname, service, 'schema.prisma'),
    datasource: {
      url,
      ...(shadow ? { shadowDatabaseUrl: shadow.toString() } : {}),
    },
    migrations: {
      path: path.join(__dirname, service, 'migrations'),
      adapter: () =>
        new PrismaPg({ connectionString: url }, { schema: service }),
    },
  });
}
