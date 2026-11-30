import {
  Inject,
  Injectable,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';

import {
  REDIS_CLIENT,
  type RedisClient,
} from '../../../libs/redis/redis-client.provider';
import { StreamConsumer } from '../../../libs/event-streams/stream-consumer';
import { PrismaService } from '../../../prisma/prisma.service';

/** The consumer group billing reads `llm-call.recorded` as. */
export const LLM_CALL_CONSUMER_GROUP = 'billing';

/**
 * Writes the LLM call rows other services publish. The row id is the primary
 * key and duplicates are skipped, so a redelivered batch inserts nothing. A
 * database failure rejects the batch, which stays pending and is retried.
 */
@Injectable()
export class LlmCallConsumer implements OnModuleInit, OnModuleDestroy {
  private readonly consumer: StreamConsumer<'llm-call.recorded'>;

  constructor(
    @Inject(REDIS_CLIENT) redis: RedisClient,
    private readonly prisma: PrismaService,
  ) {
    this.consumer = new StreamConsumer(redis, {
      type: 'llm-call.recorded',
      group: LLM_CALL_CONSUMER_GROUP,
      handle: async (events) => {
        await this.prisma.llmCallRecord.createMany({
          data: events.map((event) => event.payload),
          skipDuplicates: true,
        });
      },
    });
  }

  onModuleInit(): void {
    this.consumer.start();
  }

  async onModuleDestroy(): Promise<void> {
    await this.consumer.stop();
  }
}
