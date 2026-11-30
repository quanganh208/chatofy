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

export function serviceDatabase(
  service: DatabaseService,
  mode: DatabaseMode,
  monolithUrl: string,
  env: NodeJS.ProcessEnv = process.env,
): ServiceDatabase {
  if (mode === 'monolith') {
    return { connectionString: monolithUrl, schema: 'public' };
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
