/**
 * Which database and schema a service's Prisma client talks to.
 *
 * The composition root decides, not the environment: `AppModule` binds
 * `DATABASE_MODE` to `monolith`, where every service shares `DATABASE_URL` with
 * its tables still in `public` until the data move. Anything else is a split
 * service, which reads only its own `<SVC>_DATABASE_URL` and its own schema. A
 * client with no mode bound fails closed to split.
 *
 * There is deliberately no fallback to `DATABASE_URL` in split mode: a service
 * that silently reached the monolith's `public` tables would answer from the
 * wrong data, and nothing would fail. Like every split-only key, the URL comes
 * from the raw environment, not the env schema.
 *
 * The converse holds too: `DATABASE_URL` is optional in the env schema, since
 * a split deployment carries none, so the monolith requires it here, where it
 * is read, and refuses to build a client without it.
 */
export const DATABASE_SERVICES = [
  'identity',
  'workspace',
  'billing',
  'conference',
] as const;
export type DatabaseService = (typeof DATABASE_SERVICES)[number];

export type DatabaseMode = 'monolith' | 'split';
export const DATABASE_MODE = Symbol('DATABASE_MODE');

export interface ServiceDatabase {
  connectionString: string;
  /** The Postgres schema the generated client qualifies its queries with. */
  schema: string;
}

export function serviceDatabaseUrlKey(service: DatabaseService): string {
  return `${service.toUpperCase()}_DATABASE_URL`;
}

/**
 * The monolith's `DATABASE_URL`, or a refusal to boot naming it. Every reader
 * of the whole-database URL goes through here — the services' clients in
 * monolith mode and the credits CLI's legacy client — so none of them can
 * hand an absent URL to the driver and fail later, at the first query.
 */
export function requireMonolithDatabaseUrl(url: string | undefined): string {
  if (!url) {
    throw new Error(
      "DATABASE_URL must be set: the monolith reaches every service's data through it",
    );
  }
  return url;
}

export function serviceDatabase(
  service: DatabaseService,
  mode: DatabaseMode,
  monolithUrl: string | undefined,
  env: NodeJS.ProcessEnv = process.env,
): ServiceDatabase {
  if (mode === 'monolith') {
    return {
      connectionString: requireMonolithDatabaseUrl(monolithUrl),
      schema: 'public',
    };
  }
  const key = serviceDatabaseUrlKey(service);
  const url = env[key];
  if (!url) {
    throw new Error(
      `${key} must be set: a split ${service} reaches its data only through it`,
    );
  }
  return { connectionString: url, schema: service };
}
