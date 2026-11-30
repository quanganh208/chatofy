/**
 * Proves the four per-service schemas (prisma/<svc>/) still describe exactly
 * the monolith's (prisma/schema.prisma), which stays authoritative until the
 * cutover. Run with plain Node 26, which strips the types itself:
 *
 *   node apps/api/scripts/check-service-schemas-match-monolith.mts
 *     Static check: every monolith model is in exactly one service schema, and
 *     its block is identical there (comments and blank lines aside).
 *
 *   MONOLITH_DATABASE_URL=... SERVICES_DATABASE_URL=... node <same>
 *     Also compares two migrated databases: one built by the monolith chain
 *     (tables in `public`), one by the four service chains (tables in their
 *     schemas). Columns with type, nullability and default, every index, every
 *     constraint and the extensions must match once schema names are
 *     normalized. This is what catches SQL the chains carry by hand and Prisma
 *     cannot express: CHECKs, the NOT NULL on list columns, the trigram index.
 *     Column ORDER is ignored: it is cosmetic, and prod's already differs.
 *
 * Exits 1 on any difference and prints each one.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { PrismaPg } from '@prisma/adapter-pg';

const SERVICES = ['identity', 'workspace', 'billing', 'conference'] as const;
const prismaDir = path.join(import.meta.dirname, '..', 'prisma');

const problems: string[] = [];

/** model name -> its block, with comments and blank lines dropped. */
function modelBlocks(file: string): Map<string, string> {
  const text = readFileSync(file, 'utf8');
  const blocks = new Map<string, string>();
  for (const match of text.matchAll(/^model (\w+) \{\n([\s\S]*?)^\}/gm)) {
    const body = match[2]
      .split('\n')
      .map((line) => line.replace(/\s*\/\/.*$/, '').trim())
      .filter((line) => line !== '')
      .map((line) => line.replace(/\s+/g, ' '))
      .join('\n');
    blocks.set(match[1], body);
  }
  return blocks;
}

function checkSchemaFiles(): void {
  const monolith = modelBlocks(path.join(prismaDir, 'schema.prisma'));
  const owner = new Map<string, string>();
  for (const service of SERVICES) {
    const blocks = modelBlocks(path.join(prismaDir, service, 'schema.prisma'));
    for (const [model, body] of blocks) {
      const previous = owner.get(model);
      if (previous) {
        problems.push(`model ${model} is in both ${previous} and ${service}`);
        continue;
      }
      owner.set(model, service);
      const expected = monolith.get(model);
      if (expected === undefined) {
        problems.push(`model ${model} (${service}) is not in the monolith`);
      } else if (expected !== body) {
        problems.push(`model ${model} (${service}) differs from the monolith`);
      }
    }
  }
  for (const model of monolith.keys()) {
    if (!owner.has(model)) problems.push(`model ${model} is in no service`);
  }
  console.log(
    `schema files: ${monolith.size} monolith models, ${owner.size} in services`,
  );
}

const CATALOG_QUERIES = {
  // format_type keeps the modifiers (`timestamp(3)`, `varchar(n)`).
  column: `
    SELECT cl.relname || '.' || a.attname || ' ' || format_type(a.atttypid, a.atttypmod)
      || CASE WHEN a.attnotnull THEN ' not null' ELSE '' END
      || COALESCE(' default ' || pg_get_expr(d.adbin, d.adrelid), '') AS item
    FROM pg_attribute a
    JOIN pg_class cl ON cl.oid = a.attrelid AND cl.relkind = 'r'
    JOIN pg_namespace n ON n.oid = cl.relnamespace
    LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
    WHERE n.nspname = ANY($1) AND cl.relname <> '_prisma_migrations'
      AND a.attnum > 0 AND NOT a.attisdropped`,
  index: `
    SELECT indexdef AS item FROM pg_indexes
    WHERE schemaname = ANY($1) AND tablename <> '_prisma_migrations'`,
  constraint: `
    SELECT cl.relname || '.' || co.conname || ' ' || pg_get_constraintdef(co.oid) AS item
    FROM pg_constraint co
    JOIN pg_class cl ON cl.oid = co.conrelid
    JOIN pg_namespace n ON n.oid = cl.relnamespace
    WHERE n.nspname = ANY($1) AND cl.relname <> '_prisma_migrations'`,
  extension: `SELECT extname || ' in ' || extnamespace::regnamespace AS item FROM pg_extension`,
} as const;

// Every schema qualifier goes, `public` too: catalog functions print a name
// unqualified when its schema is on the session's search_path, which `public`
// is in the monolith database and the service schemas are not.
const SCHEMA_NAMES = new RegExp(`\\b(public|${SERVICES.join('|')})\\.`, 'g');

/**
 * `planSchema` holds `Plan`, the one table a chain seeds: its rows are compared
 * too, since a baseline that forgot the seed passes every catalog query.
 */
async function catalog(
  url: string,
  schemas: string[],
  planSchema: string,
): Promise<Map<string, number>> {
  const adapter = await new PrismaPg({ connectionString: url }).connect();
  try {
    const items = new Map<string, number>();
    for (const [kind, sql] of Object.entries(CATALOG_QUERIES)) {
      const result = await adapter.queryRaw({
        sql,
        args: kind === 'extension' ? [] : [schemas],
        argTypes:
          kind === 'extension' ? [] : [{ scalarType: 'string', arity: 'list' }],
      });
      for (const [item] of result.rows as [string][]) {
        const key = `${kind}: ${item.replace(SCHEMA_NAMES, '')}`;
        items.set(key, (items.get(key) ?? 0) + 1);
      }
    }
    const seed = await adapter.queryRaw({
      sql: `SELECT to_jsonb(p)::text FROM "${planSchema}"."Plan" p`,
      args: [],
      argTypes: [],
    });
    for (const [row] of seed.rows as [string][]) {
      const key = `seed: Plan ${row}`;
      items.set(key, (items.get(key) ?? 0) + 1);
    }
    return items;
  } finally {
    await adapter.dispose();
  }
}

async function checkDatabases(
  monolithUrl: string,
  servicesUrl: string,
): Promise<void> {
  const monolith = await catalog(monolithUrl, ['public'], 'public');
  const services = await catalog(servicesUrl, [...SERVICES], 'billing');
  for (const [item, count] of monolith) {
    if ((services.get(item) ?? 0) !== count)
      problems.push(`only in the monolith chain: ${item}`);
  }
  for (const [item, count] of services) {
    if ((monolith.get(item) ?? 0) !== count)
      problems.push(`only in the service chains: ${item}`);
  }
  console.log(`databases: ${monolith.size} catalog items compared`);
}

checkSchemaFiles();
const monolithUrl = process.env.MONOLITH_DATABASE_URL;
const servicesUrl = process.env.SERVICES_DATABASE_URL;
if (monolithUrl && servicesUrl) {
  await checkDatabases(monolithUrl, servicesUrl);
} else {
  console.log(
    'databases: skipped (set MONOLITH_DATABASE_URL and SERVICES_DATABASE_URL)',
  );
}

for (const problem of problems) console.error(problem);
if (problems.length > 0) {
  console.error(`${problems.length} difference(s)`);
  process.exit(1);
}
console.log('the service schemas match the monolith');
