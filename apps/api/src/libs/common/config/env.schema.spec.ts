import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { envSchema } from './env.schema';

/**
 * Holds the two `.env` templates — the repo-root dev one and prod.env.example —
 * and the schema together.
 *
 * They are two descriptions of one thing, and they drifted apart the first time
 * the schema gained a key: the two live-translation knobs landed in the schema
 * and reached `.env.example` a commit later. Worse than a missing line is a
 * copied one — a template that ships `PORT=3000` as a live value makes every
 * copy of it override a default it never meant to touch, and the override then
 * has to be maintained by hand forever.
 *
 * So the templates carry two line forms, and each one is checked:
 *
 *   KEY=value      a live value. Either the key has no schema default, or the
 *                  value deliberately differs from it.
 *   # KEY=value    switched off. Where the key has a schema default, this is
 *                  that default shown for reference, and it must still BE the
 *                  default or the comment is a lie.
 *
 * Prose inside a comment block is not a key line: a documented example is
 * indented further (`#   GEMINI_API_KEY=key-a,key-b`), and only `# ` followed
 * directly by the name counts.
 */

// `__dirname`, not `import.meta.url`: this app builds to CommonJS, where the
// meta-property is a compile error. From src/libs/common/config that is apps/api.
const read = (name: string) =>
  readFileSync(resolve(__dirname, '../../../..', name), 'utf8');

const LIVE_LINE = /^([A-Z][A-Z0-9_]*)=(.*)$/gm;
// The value group is `\S*`, not `.*`: a comment paragraph that line-wraps so
// a `KEY=value` lands at the start of a `# ` line would otherwise register as
// a commented default, which it is not. That has happened twice already. A
// real commented value never contains a space, and if one ever does the key
// simply stops being documented — which the first assertion below fails on,
// loudly, rather than quietly dropping it from the checks.
const COMMENTED_LINE = /^# ([A-Z][A-Z0-9_]*)=(\S*)$/gm;

type Line = { key: string; value: string };

const collect = (text: string, pattern: RegExp): Line[] =>
  [...text.matchAll(pattern)].map((match) => ({
    key: match[1] ?? '',
    value: (match[2] ?? '').trim(),
  }));

/**
 * The value the schema falls back to when a key is absent, as the string a
 * template would spell it, or `undefined` when the key has no default at all
 * (required keys, and the optionals whose absence means "feature off").
 */
const defaultFor = (key: string): string | undefined => {
  const field = envSchema.shape[key as keyof typeof envSchema.shape];
  if (field === undefined) return undefined;
  const parsed = field.safeParse(undefined);
  if (!parsed.success || parsed.data === undefined) return undefined;
  const spelled = String(parsed.data);
  // A `z.preprocess` that does not special-case `undefined` the way
  // booleanFromEnv does would stringify into one of these, and the gate
  // would then enforce that nonsense as the default. Fail on the schema
  // instead of on the template it would accuse.
  if (['undefined', 'null', 'NaN', '[object Object]'].includes(spelled)) {
    throw new Error(
      `${key} has a default that does not survive being written into a .env line: ${spelled}`,
    );
  }
  return spelled;
};

/**
 * Whether a commented line contradicts the default it is showing.
 *
 * Only keys that HAVE a default are judged. A commented line means two
 * different things across these files: in `.env.example` it is the schema's own
 * default, shown so nobody copies it into a live override; in `prod.env.example`
 * it is more often an optional block left switched off, with a value suggested
 * for whoever turns it on (the SMTP four) or a default that belongs to compose
 * rather than to this schema (the PROD_LOCAL_* sidecar knobs). Judging those
 * against a schema default they never claimed to have would be a false alarm.
 *
 * The constraint this leaves: a key that HAS a default cannot be shown
 * commented with a SUGGESTED override — `# TRUST_PROXY_HOPS=1` in the prod
 * template fails here, and the message will read as if the template were
 * wrong. Write the suggestion in prose instead. Allowing it would mean no
 * longer checking commented defaults at all, which is the check that catches
 * the drift this file exists for.
 */
const showsStaleDefault = ({ key, value }: Line): boolean => {
  const fallback = defaultFor(key);
  return fallback !== undefined && value !== fallback;
};

/**
 * A commented key line whose value carries a space.
 *
 * {@link COMMENTED_LINE} deliberately stops at the first space so a comment
 * paragraph wrapping onto `# KEY=value ...` is read as prose, not as a
 * commented default. The cost is that a REAL commented default which gains a
 * stray word simply stops being checked — invisible in `prod.env.example`,
 * which has no assertion that every key is present to trip over its absence.
 *
 * So the ambiguity itself is the failure. Only a name the file's own consumers
 * recognise counts, which leaves ordinary prose alone; when it does fire, the
 * fix is to reword the sentence or repair the value, and either way a human
 * decides which of the two a line was meant to be.
 */
const AMBIGUOUS_LINE = /^# ([A-Z][A-Z0-9_]*)=(.*)$/gm;

const ambiguousLines = (text: string, known: string[]): string[] =>
  collect(text, AMBIGUOUS_LINE)
    .filter((line) => known.includes(line.key) && /\s/.test(line.value))
    .map((line) => `${line.key}=${line.value}`);

/**
 * A live line the schema would refuse at boot.
 *
 * Equality-with-default catches a copied default; it says nothing about whether
 * a value is valid at all, so `SMTP_PORT=four-six-five` sat in a template
 * unchallenged until the first deployment that copied it. Empty is skipped —
 * that is the spelling for "unset" and every optional accepts it.
 */
const unparseableLines = (lines: Line[]): string[] =>
  lines
    .filter((line) => line.value !== '')
    .filter((line) => {
      const field = envSchema.shape[line.key as keyof typeof envSchema.shape];
      return field !== undefined && !field.safeParse(line.value).success;
    })
    .map((line) => line.key);

const schemaKeys = Object.keys(envSchema.shape);

/**
 * The keys the schema REFUSES to boot without — where parsing an absent value
 * fails outright, rather than falling back to a default or meaning "feature
 * off", plus the keys optional to the schema because a split service has no
 * use for them, which the monolith both templates configure refuses to boot
 * without: DATABASE_URL, and identity's AUTH_JWT_SECRET (purpose tokens) and
 * AUTH_JWT_PRIVATE_KEY (access tokens).
 *
 * Used only on the production template, which carries a subset of the keys by
 * design. A subset is fine; a subset missing one of these is a deploy that
 * refuses to boot with the operator already committed, which is the drift this
 * file exists to catch.
 */
const requiredKeys = [
  ...schemaKeys.filter(
    (key) =>
      !envSchema.shape[key as keyof typeof envSchema.shape].safeParse(undefined)
        .success,
  ),
  // Optional to the schema, required by the monolith the templates configure.
  'DATABASE_URL',
  'AUTH_JWT_SECRET',
  'AUTH_JWT_PRIVATE_KEY',
];

/**
 * Keys the schema still reads only to refuse a value that no longer means
 * anything, so a stale env file fails loudly instead of being ignored. The
 * templates do not offer them.
 */
const RETIRED_KEYS = ['AUTH_JWT_SIGN_ALG'];

describe('defaults', () => {
  // The least an env can hold and still boot. Each default below is what a
  // deployment used to restate in its own file; asserting them here is what
  // keeps prod.env free of them.
  const minimal = envSchema.parse({
    AUTH_JWT_SECRET: 'x'.repeat(32),
  });

  it('sends mail through Gmail over SMTPS', () => {
    expect(minimal.SMTP_HOST).toBe('smtp.gmail.com');
    expect(minimal.SMTP_PORT).toBe(465);
  });

  it('translates with Command Code', () => {
    expect(minimal.AI_TRANSLATION_PROVIDER).toBe('commandcode');
  });

  it('leaves CORS to follow WEB_BASE_URL', () => {
    expect(minimal.CORS_ORIGIN).toBeUndefined();
  });

  it('has no switch for meetings, which always load', () => {
    expect(minimal).not.toHaveProperty('CONFERENCE_ENABLED');
  });
});

describe('DATABASE_URL', () => {
  // A split service boots with no whole-database URL; the monolith's own
  // refusal is in service-database.spec.ts, where the URL is read.
  const base = { AUTH_JWT_SECRET: 'x'.repeat(32) };

  it('may be absent, as in a split deployment', () => {
    expect(envSchema.parse(base).DATABASE_URL).toBeUndefined();
  });

  it('reads a blank placeholder as absent', () => {
    expect(
      envSchema.parse({ ...base, DATABASE_URL: '' }).DATABASE_URL,
    ).toBeUndefined();
  });

  it('still refuses a value that is not a URL', () => {
    expect(
      envSchema.safeParse({ ...base, DATABASE_URL: 'not a url' }).success,
    ).toBe(false);
  });
});

describe('access-token keys', () => {
  it('lets a service that neither signs nor mints links boot without either', () => {
    const env = envSchema.parse({});
    expect(env.AUTH_JWT_SECRET).toBeUndefined();
    expect(env.AUTH_JWT_PRIVATE_KEY).toBeUndefined();
  });

  it('still refuses a purpose-token secret shorter than 32 characters', () => {
    expect(
      envSchema.safeParse({ AUTH_JWT_SECRET: 'x'.repeat(31) }).success,
    ).toBe(false);
  });

  it('tolerates a leftover AUTH_JWT_SIGN_ALG=EdDSA', () => {
    expect(envSchema.safeParse({ AUTH_JWT_SIGN_ALG: 'EdDSA' }).success).toBe(
      true,
    );
    expect(envSchema.safeParse({ AUTH_JWT_SIGN_ALG: '' }).success).toBe(true);
  });

  it('refuses AUTH_JWT_SIGN_ALG=HS256 with a message that says why', () => {
    const result = envSchema.safeParse({ AUTH_JWT_SIGN_ALG: 'HS256' });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toMatch(
      /EdDSA only; HS256 is no longer supported/,
    );
  });
});

/**
 * The two templates and the schema must agree on what a deployment has to
 * supply. Every key with no default is required to boot, so it has to be
 * visible in the dev template and the prod one — `DATABASE_URL` in prod is the
 * one exception, composed by docker-compose.prod.yml from the compose network.
 */
describe('required keys', () => {
  const namesIn = (text: string) =>
    [...collect(text, LIVE_LINE), ...collect(text, COMMENTED_LINE)].map(
      (line) => line.key,
    );

  it('are all listed in the repo-root .env.example', () => {
    const present = namesIn(read('../../.env.example'));
    expect(requiredKeys.filter((key) => !present.includes(key))).toStrictEqual(
      [],
    );
  });

  it('are all listed in prod.env.example, apart from the compose-composed one', () => {
    const present = namesIn(read('../../prod.env.example'));
    expect(
      requiredKeys.filter(
        (key) => !present.includes(key) && key !== 'DATABASE_URL',
      ),
    ).toStrictEqual([]);
  });
});

describe('.env.example (repo root)', () => {
  const text = read('../../.env.example');
  const live = collect(text, LIVE_LINE);
  const commented = collect(text, COMMENTED_LINE);
  const documented = [...live, ...commented];

  // Read by Prisma's own CLI rather than by this app, so it is deliberately
  // absent from the schema — see the note on the key in the template.
  // The one dev file serves more readers than this schema, and this block owns
  // the "nothing nobody reads" check for all of them.
  const composeDefaults = new Map(
    [
      ...read('../../docker-compose.yml').matchAll(
        /\$\{([A-Z][A-Z0-9_]*):-([^}]*)\}/g,
      ),
    ].map((match) => [match[1] ?? '', match[2] ?? '']),
  );
  const NON_SCHEMA_KEYS = [
    // The web, through apps/web/src/config. Mirrored as WEB_ONLY_KEYS in
    // apps/web/src/config/env-example.spec.ts, which fails if the web stops
    // reading one.
    'AUTH_SECRET',
    'AUTH_GOOGLE_SECRET',
    'NEXT_PUBLIC_API_BASE_URL',
    // Tooling: prisma's migrate diff, model downloads, the translation judge,
    // and the ElevenLabs Scribe reference the benchmarks grade against.
    'SHADOW_DATABASE_URL',
    'HF_TOKEN',
    'ANTHROPIC_API_KEY',
    'ELEVENLABS_API_KEY',
    // Docker Compose interpolation.
    ...composeDefaults.keys(),
  ];

  it('documents every key the schema reads', () => {
    const documentedKeys = documented.map((line) => line.key);
    expect(
      schemaKeys.filter(
        (key) => !documentedKeys.includes(key) && !RETIRED_KEYS.includes(key),
      ),
    ).toStrictEqual([]);
  });

  it('offers no retired key', () => {
    expect(
      documented
        .map((line) => line.key)
        .filter((key) => RETIRED_KEYS.includes(key)),
    ).toStrictEqual([]);
  });

  it('documents nothing the schema cannot read', () => {
    expect(
      documented
        .map((line) => line.key)
        .filter(
          (key) => !schemaKeys.includes(key) && !NON_SCHEMA_KEYS.includes(key),
        ),
    ).toStrictEqual([]);
  });

  it('leaves no commented line ambiguous between a default and prose', () => {
    expect(
      ambiguousLines(text, [...schemaKeys, ...NON_SCHEMA_KEYS]),
    ).toStrictEqual([]);
  });

  it('offers no live value the schema would refuse at boot', () => {
    expect(unparseableLines(live)).toStrictEqual([]);
  });

  it('names each key once', () => {
    const keys = documented.map((line) => line.key);
    expect(
      keys.filter((key, index) => keys.indexOf(key) !== index),
    ).toStrictEqual([]);
  });

  it('spends no live line on a value the schema already defaults to', () => {
    expect(
      live
        .filter((line) => line.value === defaultFor(line.key))
        .map((line) => line.key),
    ).toStrictEqual([]);
  });

  it('keeps every commented line equal to the default it claims to show', () => {
    expect(
      commented
        .filter((line) => showsStaleDefault(line))
        .map((line) => `${line.key}=${line.value}`),
    ).toStrictEqual([]);
  });

  it('documents every variable docker-compose.yml reads', () => {
    const documentedKeys = documented.map((line) => line.key);
    expect(
      [...composeDefaults.keys()].filter(
        (key) => !documentedKeys.includes(key),
      ),
    ).toStrictEqual([]);
  });

  it('shows the same default Compose applies', () => {
    expect(
      commented
        .filter(
          (line) =>
            composeDefaults.has(line.key) &&
            composeDefaults.get(line.key) !== line.value,
        )
        .map(
          (line) =>
            `${line.key}: compose=${composeDefaults.get(line.key)} template=${line.value}`,
        ),
    ).toStrictEqual([]);
  });
});

describe('prod.env.example', () => {
  const text = read('../../prod.env.example');
  const live = collect(text, LIVE_LINE);
  const commented = collect(text, COMMENTED_LINE);

  // This template is copied to one file the whole deployment shares, so it
  // carries keys three other consumers read: the compose file itself, the
  // postgres image, and the web app's Auth.js setup.
  const NON_SCHEMA_KEYS = [
    'POSTGRES_PASSWORD',
    'AUTH_SECRET',
    // AUTH_URL is deliberately absent: docker-compose.prod.yml derives it from
    // WEB_BASE_URL, so setting it here would be a second copy of one value.
    // Leaving it off this list is what makes the template fail if it comes back.
    'AUTH_GOOGLE_SECRET',
    'NEXT_PUBLIC_API_BASE_URL',
    // Sidecar thread and concurrency knobs, read by docker-compose.prod.yml and
    // passed to the services under their unprefixed names. The PROD_ prefix
    // keeps them from colliding with the dev stack's values in a shell that has
    // both.
    'PROD_LOCAL_STT_THREADS',
    'PROD_LOCAL_TTS_THREADS',
    'PROD_LOCAL_STT_CONCURRENCY',
  ];

  // Supplied by docker-compose.prod.yml's per-service `environment:`, composed
  // from the compose network — `postgres:5432`, which no file copied to a host
  // could know. Setting it here would be outranked anyway.
  const COMPOSE_PINNED_KEYS = ['DATABASE_URL'];

  it('leaves no commented line ambiguous between a default and prose', () => {
    expect(
      ambiguousLines(text, [...schemaKeys, ...NON_SCHEMA_KEYS]),
    ).toStrictEqual([]);
  });

  it('offers no live value the schema would refuse at boot', () => {
    expect(unparseableLines(live)).toStrictEqual([]);
  });

  it('carries every key the schema refuses to boot without', () => {
    const present = [...live, ...commented].map((line) => line.key);
    expect(
      requiredKeys.filter(
        (key) => !present.includes(key) && !COMPOSE_PINNED_KEYS.includes(key),
      ),
    ).toStrictEqual([]);
  });

  it('carries nothing the schema and the deployment both cannot read', () => {
    expect(
      [...live, ...commented]
        .map((line) => line.key)
        .filter(
          (key) => !schemaKeys.includes(key) && !NON_SCHEMA_KEYS.includes(key),
        ),
    ).toStrictEqual([]);
  });

  it('spends no live line on a value the schema already defaults to', () => {
    expect(
      live
        .filter((line) => line.value === defaultFor(line.key))
        .map((line) => line.key),
    ).toStrictEqual([]);
  });

  it('keeps every commented line equal to the default it claims to show', () => {
    expect(
      commented
        .filter((line) => showsStaleDefault(line))
        .map((line) => `${line.key}=${line.value}`),
    ).toStrictEqual([]);
  });
});
