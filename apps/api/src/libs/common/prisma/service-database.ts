/**
 * Which database and schema a service's Prisma client talks to.
 *
 * Every service reads only its own `<SVC>_DATABASE_URL` and its own schema,
 * whether it runs as its own process or composed with the others in
 * `AppModule` (dev and e2e, where the four URLs name schemas on one database).
 *
 * There is deliberately no fallback to another URL: a service that silently
 * reached another schema would answer from the wrong data, and nothing would
 * fail. The URL comes from the raw environment, not the env schema.
 */
export const DATABASE_SERVICES = [
  'identity',
  'workspace',
  'billing',
  'conference',
] as const;
export type DatabaseService = (typeof DATABASE_SERVICES)[number];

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
  env: NodeJS.ProcessEnv = process.env,
): ServiceDatabase {
  const key = serviceDatabaseUrlKey(service);
  const url = env[key];
  if (!url) {
    throw new Error(
      `${key} must be set: ${service} reaches its data only through it`,
    );
  }
  return { connectionString: url, schema: service };
}
