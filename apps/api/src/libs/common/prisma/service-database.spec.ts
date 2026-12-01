import { describe, expect, it } from 'vitest';

import { serviceDatabase, serviceDatabaseUrlKey } from './service-database';

describe('serviceDatabase', () => {
  it('gives a service its own URL and schema', () => {
    expect(
      serviceDatabase('billing', {
        BILLING_DATABASE_URL: 'postgresql://billing_svc@db/chatofy',
      }),
    ).toEqual({
      connectionString: 'postgresql://billing_svc@db/chatofy',
      schema: 'billing',
    });
  });

  it('never falls back to another URL when a service has none', () => {
    expect(() =>
      serviceDatabase('conference', {
        DATABASE_URL: 'postgresql://app@db/chatofy',
        IDENTITY_DATABASE_URL: 'postgresql://identity_svc@db/chatofy',
      }),
    ).toThrow(/CONFERENCE_DATABASE_URL must be set/);
  });

  it('names the key after the service', () => {
    expect(serviceDatabaseUrlKey('workspace')).toBe('WORKSPACE_DATABASE_URL');
  });
});
