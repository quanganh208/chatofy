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

  constructor(
    config: ConfigService<Env, true>,
    @Optional() @Inject(DATABASE_MODE) mode: DatabaseMode | null,
  ) {
    super({
      adapter: servicePrismaAdapter(
        'workspace',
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
