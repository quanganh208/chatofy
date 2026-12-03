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
import { BillingPrismaService } from '../prisma/billing-prisma.service';
import type { LlmCallRecorded } from '@chatofy/types/internal';

/** The consumer group billing reads `llm-call.recorded` as. */
export const LLM_CALL_CONSUMER_GROUP = 'billing';

/**
 * Writes the LLM call rows other services publish. The row id is the primary
 * key and duplicates are skipped, so a redelivered batch inserts nothing. A
 * failed insert rejects the batch, which stays pending and is retried.
 */
@Injectable()
export class LlmCallConsumer implements OnModuleInit, OnModuleDestroy {
  private readonly consumer: StreamConsumer<'llm-call.recorded'>;

  constructor(
    @Inject(REDIS_CLIENT) redis: RedisClient,
    private readonly prisma: BillingPrismaService,
  ) {
    this.consumer = new StreamConsumer(redis, {
      type: 'llm-call.recorded',
      group: LLM_CALL_CONSUMER_GROUP,
      handle: (events) => this.write(events.map((event) => event.payload)),
    });
  }

  /**
   * One insert, skipping ids already written, so a redelivered batch inserts
   * nothing. Any failure leaves the batch pending: the event schema bounds
   * every column to what Postgres accepts, so a failure is the database, not
   * a row, and dropping rows on it would lose them.
   */
  private async write(rows: LlmCallRecorded[]): Promise<void> {
    await this.prisma.llmCallRecord.createMany({
      data: rows,
      skipDuplicates: true,
    });
  }

  onModuleInit(): void {
    this.consumer.start();
  }

  async onModuleDestroy(): Promise<void> {
    await this.consumer.stop();
  }
}
