import {
  Inject,
  Injectable,
  Optional,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { Env } from '../../../libs/common/config/env.schema';
import { readMaxConnections } from '../../../libs/common/prisma/max-connections';
import {
  POOL_SIZE,
  type PooledDatabaseClient,
} from '../../../libs/common/prisma/pool-budget';
import {
  DATABASE_MODE,
  type DatabaseMode,
} from '../../../libs/common/prisma/service-database';
import { servicePrismaAdapter } from '../../../libs/common/prisma/service-prisma-adapter';
import { PrismaClient } from '../generated/prisma/client';

/**
 * Billing's own Prisma client, generated from prisma/billing/schema.prisma so
 * it knows only billing's models: plans, the credits ledger, payments and
 * recorded model calls.
 */
@Injectable()
export class BillingPrismaService
  extends PrismaClient
  implements OnModuleInit, OnApplicationShutdown, PooledDatabaseClient
{
  readonly poolName = 'billing';
  readonly poolSize = POOL_SIZE.billing;

  constructor(
    config: ConfigService<Env, true>,
    @Optional() @Inject(DATABASE_MODE) mode: DatabaseMode | null,
  ) {
    super({
      adapter: servicePrismaAdapter(
        'billing',
        mode,
        config.get('DATABASE_URL', { infer: true }),
      ),
    });
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
  }

  maxConnections(): Promise<number> {
    return readMaxConnections(this);
  }

  /** At application shutdown, after every module's own teardown, as PrismaService. */
  async onApplicationShutdown(): Promise<void> {
    await this.$disconnect();
  }
}
