import {
  Inject,
  Injectable,
  Optional,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';

import type { Env } from '../../../libs/common/config/env.schema';
import { readMaxConnections } from '../../../libs/common/prisma/max-connections';
import {
  POOL_SIZE,
  type PooledDatabaseClient,
} from '../../../libs/common/prisma/pool-budget';
import {
  DATABASE_MODE,
  type DatabaseMode,
  serviceDatabase,
} from '../../../libs/common/prisma/service-database';
import { PrismaClient } from '../generated/prisma/client';

/**
 * Conference's own Prisma client, generated from prisma/conference/schema.prisma
 * so it knows only the six Conference* models.
 *
 * The schema goes to the adapter rather than the role's search_path: the
 * generated client qualifies every model query with it (`"public"."X"` by
 * default), so search_path alone would leave a split service reading `public`.
 */
@Injectable()
export class ConferencePrismaService
  extends PrismaClient
  implements OnModuleInit, OnApplicationShutdown, PooledDatabaseClient
{
  readonly poolName = 'conference';
  readonly poolSize = POOL_SIZE.conference;

  constructor(
    config: ConfigService<Env, true>,
    @Optional() @Inject(DATABASE_MODE) mode: DatabaseMode | null,
  ) {
    const db = serviceDatabase(
      'conference',
      mode ?? 'split',
      config.get('DATABASE_URL', { infer: true }),
    );
    super({
      adapter: new PrismaPg(
        { connectionString: db.connectionString, max: POOL_SIZE.conference },
        { schema: db.schema },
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
