import { Logger } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  requireSplitEnv,
  splitEnvWarnings,
  SPLIT_SERVICES,
  type SplitService,
} from './require-split-env';

const token = (c: string) => c.repeat(32);
const complete: NodeJS.ProcessEnv = {
  IDENTITY_CLIENT: 'http',
  IDENTITY_SERVICE_URL: 'http://identity:3000',
  CREDIT_LEDGER: 'http',
  BILLING_SERVICE_URL: 'http://billing:3000',
  INTERNAL_TOKEN_WORKSPACE: token('w'),
  INTERNAL_TOKEN_BILLING: token('b'),
  INTERNAL_TOKEN_CONFERENCE: token('c'),
  INTERNAL_TOKEN_REALTIME_TRANSLATE: token('r'),
  // Presence only: env validation loads and self-tests the key.
  AUTH_JWT_PRIVATE_KEY: 'a-key-line',
  EVENT_TRANSPORT: 'redis-stream',
  CONFERENCE_DATABASE_URL: 'postgresql://conference_svc@db:5432/chatofy',
  WORKSPACE_DATABASE_URL: 'postgresql://workspace_svc@db:5432/chatofy',
  IDENTITY_DATABASE_URL: 'postgresql://identity_svc@db:5432/chatofy',
  BILLING_DATABASE_URL: 'postgresql://billing_svc@db:5432/chatofy',
};
// Identity alone mints purpose tokens, so only its configuration carries the
// secret they derive from; every other service is complete without it.
const PURPOSE_SECRET = 's'.repeat(32);
const envFor = (service: SplitService, overrides: NodeJS.ProcessEnv = {}) => ({
  ...complete,
  ...(service === 'identity' ? { AUTH_JWT_SECRET: PURPOSE_SECRET } : {}),
  SERVICE_NAME: service,
  ...overrides,
});
const NON_IDENTITY = SPLIT_SERVICES.filter((s) => s !== 'identity');

afterEach(() => {
  vi.restoreAllMocks();
});

describe('requireSplitEnv', () => {
  it.each(SPLIT_SERVICES)(
    'lets %s boot on a complete split configuration',
    (service) => {
      expect(() => requireSplitEnv(service, envFor(service))).not.toThrow();
    },
  );

  it.each([
    'workspace',
    'conference',
    'realtime-translate',
    'billing',
  ] as const)('refuses %s on the in-process identity default', (service) => {
    expect(() =>
      requireSplitEnv(
        service,
        envFor(service, { IDENTITY_CLIENT: 'inprocess' }),
      ),
    ).toThrow(/IDENTITY_CLIENT must be http/);
    expect(() =>
      requireSplitEnv(service, envFor(service, { IDENTITY_CLIENT: undefined })),
    ).toThrow(/IDENTITY_CLIENT must be http/);
  });

  it.each(['workspace', 'conference', 'realtime-translate'] as const)(
    'refuses %s without an HTTP ledger',
    (service) => {
      expect(() =>
        requireSplitEnv(
          service,
          envFor(service, { CREDIT_LEDGER: 'inprocess' }),
        ),
      ).toThrow(/CREDIT_LEDGER must be http/);
      expect(() =>
        requireSplitEnv(
          service,
          envFor(service, { BILLING_SERVICE_URL: 'billing:3000' }),
        ),
      ).toThrow(/BILLING_SERVICE_URL/);
    },
  );

  it.each(['conference', 'workspace', 'identity', 'billing'] as const)(
    'refuses %s without its own database URL',
    (service) => {
      const key = `${service.toUpperCase()}_DATABASE_URL`;
      const message = new RegExp(`${key} must be a postgres URL`);
      expect(() =>
        requireSplitEnv(service, envFor(service, { [key]: undefined })),
      ).toThrow(message);
      expect(() =>
        requireSplitEnv(service, envFor(service, { [key]: `${service}:5432` })),
      ).toThrow(message);
    },
  );

  it('refuses identity without its signing key or its purpose-token secret', () => {
    expect(() =>
      requireSplitEnv(
        'identity',
        envFor('identity', { AUTH_JWT_PRIVATE_KEY: undefined }),
      ),
    ).toThrow(/AUTH_JWT_PRIVATE_KEY must be set/);
    expect(() =>
      requireSplitEnv(
        'identity',
        envFor('identity', { AUTH_JWT_SECRET: undefined }),
      ),
    ).toThrow(/AUTH_JWT_SECRET must be set/);
  });

  it.each(NON_IDENTITY)(
    'boots %s without AUTH_JWT_SECRET, which it never reads',
    (service) => {
      const env = envFor(service);
      expect(env).not.toHaveProperty('AUTH_JWT_SECRET');
      expect(() => requireSplitEnv(service, env)).not.toThrow();
    },
  );

  it.each(NON_IDENTITY)(
    'boots %s with AUTH_JWT_SECRET set, but warns that it should go',
    (service) => {
      const warn = vi
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      expect(() =>
        requireSplitEnv(
          service,
          envFor(service, { AUTH_JWT_SECRET: PURPOSE_SECRET }),
        ),
      ).not.toThrow();
      expect(warn).toHaveBeenCalledWith(
        expect.stringMatching(/AUTH_JWT_SECRET is set but .* never reads it/),
      );
    },
  );

  it('refuses identity when a caller it answers has no token', () => {
    expect(() =>
      requireSplitEnv(
        'identity',
        envFor('identity', { INTERNAL_TOKEN_CONFERENCE: 'short' }),
      ),
    ).toThrow(/INTERNAL_TOKEN_CONFERENCE/);
  });

  it.each(SPLIT_SERVICES)(
    'refuses %s on the in-process event transport, set or defaulted',
    (service) => {
      for (const EVENT_TRANSPORT of ['inprocess', undefined]) {
        expect(() =>
          requireSplitEnv(service, envFor(service, { EVENT_TRANSPORT })),
        ).toThrow(/EVENT_TRANSPORT must be redis-stream/);
      }
    },
  );

  it('refuses a process whose SERVICE_NAME names another service', () => {
    expect(() => requireSplitEnv('billing', envFor('workspace'))).toThrow(
      /SERVICE_NAME must be billing/,
    );
  });

  it.each(SPLIT_SERVICES)(
    'lets %s boot with no DATABASE_URL, and warns about none',
    (service) => {
      const warn = vi
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      const env = envFor(service);
      expect(env).not.toHaveProperty('DATABASE_URL');
      expect(() => requireSplitEnv(service, env)).not.toThrow();
      expect(warn).not.toHaveBeenCalled();
    },
  );

  it.each(SPLIT_SERVICES)(
    'boots %s with a DATABASE_URL set, but warns that it should go',
    (service) => {
      const warn = vi
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      expect(() =>
        requireSplitEnv(
          service,
          envFor(service, { DATABASE_URL: 'postgresql://app@db/chatofy' }),
        ),
      ).not.toThrow();
      expect(warn).toHaveBeenCalledWith(
        expect.stringMatching(
          /DATABASE_URL is set but a split service never reads it/,
        ),
      );
    },
  );

  it('names every problem at once', () => {
    expect(() => requireSplitEnv('workspace', {})).toThrow(
      /SERVICE_NAME[\s\S]*IDENTITY_CLIENT[\s\S]*CREDIT_LEDGER[\s\S]*INTERNAL_TOKEN_WORKSPACE/,
    );
  });
});

describe('splitEnvWarnings', () => {
  it('has nothing to say about a split environment without DATABASE_URL', () => {
    expect(
      splitEnvWarnings('workspace', { ...complete, DATABASE_URL: '' }),
    ).toEqual([]);
    expect(splitEnvWarnings('workspace', complete)).toEqual([]);
  });

  it('says nothing about the secret where it belongs, in identity', () => {
    expect(splitEnvWarnings('identity', envFor('identity'))).toEqual([]);
  });
});
