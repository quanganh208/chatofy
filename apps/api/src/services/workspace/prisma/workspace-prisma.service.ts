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
 * Workspace's own Prisma client, generated from prisma/workspace/schema.prisma
 * so it knows only workspace's models: conversations, minutes, translation
 * contexts, glossaries and teams.
 */
@Injectable()
export class WorkspacePrismaService
  extends PrismaClient
  implements OnModuleInit, OnApplicationShutdown, PooledDatabaseClient
{
  readonly poolName = 'workspace';
  readonly poolSize = POOL_SIZE.workspace;

  constructor() {
    super({ adapter: servicePrismaAdapter('workspace') });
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
