import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { DATABASE_SERVICES } from './service-database';
import {
  servicePrismaAdapter,
  SPLIT_SEARCH_PATH,
} from './service-prisma-adapter';

const BOOTSTRAP = path.resolve(
  __dirname,
  '../../../../../../deploy/db-split/01-roles-and-schemas.sql',
);

describe('servicePrismaAdapter', () => {
  it.each(DATABASE_SERVICES)(
    "sets %s's search_path exactly as the role bootstrap does",
    (service) => {
      const sql = readFileSync(BOOTSTRAP, 'utf8');
      const line = new RegExp(
        `ALTER ROLE ${service}_svc IN DATABASE [^\\n]* SET search_path = ([^;]+);`,
      ).exec(sql);
      expect(line?.[1]).toBe(SPLIT_SEARCH_PATH[service]);
    },
  );

  it('refuses a split URL that sets its own options', () => {
    const saved = process.env.IDENTITY_DATABASE_URL;
    process.env.IDENTITY_DATABASE_URL =
      'postgresql://identity_svc@db/chatofy?options=-c%20search_path%3Dpublic';
    try {
      expect(() =>
        servicePrismaAdapter('identity', 'split', 'postgresql://app@db/x'),
      ).toThrow(/must not set options/);
    } finally {
      if (saved === undefined) delete process.env.IDENTITY_DATABASE_URL;
      else process.env.IDENTITY_DATABASE_URL = saved;
    }
  });

  it('leaves a monolith URL alone, options included', () => {
    expect(() =>
      servicePrismaAdapter(
        'identity',
        'monolith',
        'postgresql://app@db/x?options=-c%20statement_timeout%3D5000',
      ),
    ).not.toThrow();
  });
});
