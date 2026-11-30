import { Logger } from '@nestjs/common';

import {
  INTERNAL_CALLERS,
  internalTokenEnvKey,
  type InternalCaller,
} from '../../internal-http/internal-route-allowlist';
import { MIN_INTERNAL_TOKEN_LENGTH } from '../../internal-http/internal-credentials';
import {
  type DatabaseService,
  serviceDatabaseUrlKey,
} from '../prisma/service-database';

export const SPLIT_SERVICES = [
  'identity',
  'workspace',
  'billing',
  'conference',
  'realtime-translate',
] as const;
export type SplitService = (typeof SPLIT_SERVICES)[number];

interface SplitRequirements {
  /** Selection keys that must be exactly `http`, each with the base URL it needs. */
  http: readonly { key: string; url: string }[];
  /** Caller tokens this service must hold: its own, and those of every caller it answers. */
  tokens: readonly InternalCaller[];
  /**
   * The schema whose own client this service reads through, once its code has
   * moved off the shared monolith client: its `<SVC>_DATABASE_URL` must be set.
   */
  database?: DatabaseService;
}

const ANSWERS_ALL: readonly InternalCaller[] = INTERNAL_CALLERS;
const IDENTITY_HTTP = {
  key: 'IDENTITY_CLIENT',
  url: 'IDENTITY_SERVICE_URL',
} as const;
const LEDGER_HTTP = {
  key: 'CREDIT_LEDGER',
  url: 'BILLING_SERVICE_URL',
} as const;

/**
 * What each split service needs before it may boot. The `inprocess`
 * defaults exist only for the monolith, where every service is in one
 * process; a split service left on one would reach for a module it does not
 * contain, or — worse — answer from a database that is not its own.
 */
export const SPLIT_REQUIREMENTS: Record<SplitService, SplitRequirements> = {
  identity: { http: [], tokens: ANSWERS_ALL, database: 'identity' },
  billing: {
    http: [IDENTITY_HTTP],
    tokens: ['billing', 'workspace', 'conference', 'realtime-translate'],
    database: 'billing',
  },
  workspace: {
    http: [IDENTITY_HTTP, LEDGER_HTTP],
    tokens: ['workspace'],
    database: 'workspace',
  },
  conference: {
    http: [IDENTITY_HTTP, LEDGER_HTTP],
    tokens: ['conference'],
    database: 'conference',
  },
  'realtime-translate': {
    http: [IDENTITY_HTTP, LEDGER_HTTP],
    tokens: ['realtime-translate'],
  },
};

export function isHttpUrl(value: string | undefined): boolean {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * What a split configuration may hold but should not, for `requireSplitEnv` to
 * log. Never a refusal: a key here is harmless to the service, only a
 * credential that should not be where it is.
 *
 * `DATABASE_URL` is the monolith's whole-database URL. A split service never
 * reads it — its clients take only `<SVC>_DATABASE_URL`, and in split mode
 * nothing falls back to the monolith URL — so one in a split deployment's
 * environment is a credential to every service's tables, held by a container with
 * no use for it. Warned rather than refused, so a deployment that still
 * carries it from before keeps booting while its Secret is cleaned up.
 */
export function splitEnvWarnings(env: NodeJS.ProcessEnv): string[] {
  return env.DATABASE_URL
    ? [
        'DATABASE_URL is set but a split service never reads it; ' +
          "remove the monolith's whole-database URL from this deployment",
      ]
    : [];
}

/**
 * Throws, naming every problem at once, unless `env` is a complete split
 * configuration for `service`. Reads the raw environment rather than the
 * validated config, because the monolith's schema defaults are exactly what
 * this refuses. A split entrypoint calls it before anything else.
 */
export function requireSplitEnv(
  service: SplitService,
  env: NodeJS.ProcessEnv = process.env,
): void {
  const problems: string[] = [];
  if (env.SERVICE_NAME !== service) {
    problems.push(`SERVICE_NAME must be ${service}`);
  }
  const needs = SPLIT_REQUIREMENTS[service];
  for (const { key, url } of needs.http) {
    if (env[key] !== 'http') problems.push(`${key} must be http`);
    if (!isHttpUrl(env[url])) problems.push(`${url} must be an http(s) URL`);
  }
  for (const caller of needs.tokens) {
    const key = internalTokenEnvKey(caller);
    if ((env[key] ?? '').length < MIN_INTERNAL_TOKEN_LENGTH) {
      problems.push(
        `${key} must be at least ${MIN_INTERNAL_TOKEN_LENGTH} characters`,
      );
    }
  }
  // Fail closed: a split service on the in-process transport would publish
  // into nothing and consume nothing, silently.
  if (needs.database) {
    const key = serviceDatabaseUrlKey(needs.database);
    if (!/^postgres(ql)?:\/\//.test(env[key] ?? '')) {
      problems.push(`${key} must be a postgres URL`);
    }
  }
  if (env.EVENT_TRANSPORT !== 'redis-stream') {
    problems.push('EVENT_TRANSPORT must be redis-stream');
  }
  if (service === 'identity') {
    // A split identity signs EdDSA, so no other service ever needs a secret
    // that could also sign. HS256 here would mint tokens nothing split can
    // verify. Only presence is checked; env validation loads the key itself.
    if (!env.AUTH_JWT_PRIVATE_KEY) {
      problems.push('AUTH_JWT_PRIVATE_KEY must be set');
    }
    if (env.AUTH_JWT_SIGN_ALG === 'HS256') {
      problems.push('AUTH_JWT_SIGN_ALG must not be HS256');
    }
  }
  if (problems.length > 0) {
    throw new Error(
      `${service} cannot start split:\n  ${problems.join('\n  ')}`,
    );
  }
  const logger = new Logger(`${service} split env`);
  for (const warning of splitEnvWarnings(env)) logger.warn(warning);
}
