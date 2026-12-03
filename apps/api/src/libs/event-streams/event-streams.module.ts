import { Module } from '@nestjs/common';

import { RedisModule } from '../redis/redis.module';
import { StreamPublisher } from './stream-publisher';

/**
 * Publishing service events on Redis streams. A service that consumes one
 * builds a `StreamConsumer` from `REDIS_CLIENT` (re-exported here), starts it
 * in `onModuleInit` and stops it in `onModuleDestroy`, which Nest runs before
 * the shared connection closes in `onApplicationShutdown`.
 */
@Module({
  imports: [RedisModule],
  providers: [StreamPublisher],
  exports: [StreamPublisher, RedisModule],
})
export class EventStreamsModule {}
