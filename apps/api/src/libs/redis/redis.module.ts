import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Env } from '../common/config/env.schema';
import {
  REDIS_CLIENT,
  RedisConnectionLifecycle,
  createRedisClient,
} from './redis-client.provider';

/**
 * The API's Redis seam: exports ONLY `REDIS_CLIENT`.
 *
 * Imported by every module that needs Redis. It is a static module, so Nest
 * builds it once however many modules import it: one connection, one owner of
 * its shutdown. A consumer that blocks on a read takes `client.duplicate()`
 * instead of holding this one (see libs/event-streams).
 */
@Module({
  imports: [ConfigModule],
  providers: [
    {
      provide: REDIS_CLIENT,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) =>
        createRedisClient(config.get('REDIS_URL', { infer: true })),
    },
    RedisConnectionLifecycle,
  ],
  exports: [REDIS_CLIENT],
})
export class RedisModule {}
