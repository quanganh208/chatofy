import type { TestingModuleBuilder } from '@nestjs/testing';
import { vi } from 'vitest';

import { PrismaService } from '../../src/prisma/prisma.service';
import { ConferencePrismaService } from '../../src/services/conference/prisma/conference-prisma.service';
import { BillingPrismaService } from '../../src/services/billing/prisma/billing-prisma.service';
import { IdentityPrismaService } from '../../src/services/identity/prisma/identity-prisma.service';
import { WorkspacePrismaService } from '../../src/services/workspace/prisma/workspace-prisma.service';

/**
 * Every Prisma client `AppModule` builds. A suite without a database replaces
 * all of them, or the one it forgot connects at boot and the suite dies there.
 * Each service's own client joins this list when its consumers move onto it.
 */
export const DATABASE_CLIENTS = [
  PrismaService,
  ConferencePrismaService,
  WorkspacePrismaService,
  IdentityPrismaService,
  BillingPrismaService,
] as const;

/**
 * Nothing in these suites reaches a database; the stub only has to stand in for
 * a client. `$queryRaw` answers a `SELECT 1` should anything probe it.
 */
export function databaseStub() {
  return { $queryRaw: vi.fn().mockResolvedValue([{ '?column?': 1 }]) };
}

export function withDatabaseStubs(
  builder: TestingModuleBuilder,
  stub: object = databaseStub(),
): TestingModuleBuilder {
  for (const client of DATABASE_CLIENTS) {
    builder.overrideProvider(client).useValue(stub);
  }
  return builder;
}
