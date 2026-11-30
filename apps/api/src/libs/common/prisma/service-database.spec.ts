import { describe, expect, it } from 'vitest';

import { serviceDatabase, serviceDatabaseUrlKey } from './service-database';

const MONOLITH = 'postgresql://app@db/chatofy';

describe('serviceDatabase', () => {
  it('puts every service on the monolith URL and `public` in the monolith', () => {
    expect(
      serviceDatabase('conference', 'monolith', MONOLITH, {
        CONFERENCE_DATABASE_URL: 'postgresql://conference_svc@db/chatofy',
      }),
    ).toEqual({ connectionString: MONOLITH, schema: 'public' });
  });

  it('gives a split service its own URL and schema', () => {
    expect(
      serviceDatabase('billing', 'split', MONOLITH, {
        BILLING_DATABASE_URL: 'postgresql://billing_svc@db/chatofy',
      }),
    ).toEqual({
      connectionString: 'postgresql://billing_svc@db/chatofy',
      schema: 'billing',
    });
  });

  it('never falls back to the monolith URL when a split service has none', () => {
    expect(() =>
      serviceDatabase('conference', 'split', MONOLITH, {
        DATABASE_URL: MONOLITH,
      }),
    ).toThrow(/CONFERENCE_DATABASE_URL must be set/);
  });

  it('names the key after the service', () => {
    expect(serviceDatabaseUrlKey('workspace')).toBe('WORKSPACE_DATABASE_URL');
  });
});
