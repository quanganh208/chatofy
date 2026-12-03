import {
  Injectable,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';

import { readMaxConnections } from '../../../libs/common/prisma/max-connections';
import {
  POOL_SIZE,
  type PooledDatabaseClient,
} from '../../../libs/common/prisma/pool-budget';
import { servicePrismaAdapter } from '../../../libs/common/prisma/service-prisma-adapter';
import { PrismaClient } from '../generated/prisma/client';

/**
 * Conference's own Prisma client, generated from prisma/conference/schema.prisma
 * so it knows only the six Conference* models.
 */
@Injectable()
export class ConferencePrismaService
  extends PrismaClient
  implements OnModuleInit, OnApplicationShutdown, PooledDatabaseClient
{
  readonly poolName = 'conference';
  readonly poolSize = POOL_SIZE.conference;

  constructor() {
    super({ adapter: servicePrismaAdapter('conference') });
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
  }

  maxConnections(): Promise<number> {
    return readMaxConnections(this);
  }

  /** At application shutdown, after every module's own teardown, so every provider that writes on its way out still finds the pool open. */
  async onApplicationShutdown(): Promise<void> {
    await this.$disconnect();
  }
}
