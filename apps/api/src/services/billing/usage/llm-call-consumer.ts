import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';

import {
  REDIS_CLIENT,
  type RedisClient,
} from '../../../libs/redis/redis-client.provider';
import { StreamConsumer } from '../../../libs/event-streams/stream-consumer';
import { PrismaService } from '../../../prisma/prisma.service';
import type { LlmCallRecorded } from '@chatofy/types/internal';

/** The consumer group billing reads `llm-call.recorded` as. */
export const LLM_CALL_CONSUMER_GROUP = 'billing';

/**
 * Writes the LLM call rows other services publish. The row id is the primary
 * key and duplicates are skipped, so a redelivered batch inserts nothing. A
 * database outage rejects the batch, which stays pending and is retried.
 */
@Injectable()
export class LlmCallConsumer implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(LlmCallConsumer.name);
  private readonly consumer: StreamConsumer<'llm-call.recorded'>;

  constructor(
    @Inject(REDIS_CLIENT) redis: RedisClient,
    private readonly prisma: PrismaService,
  ) {
    this.consumer = new StreamConsumer(redis, {
      type: 'llm-call.recorded',
      group: LLM_CALL_CONSUMER_GROUP,
      handle: (events) => this.write(events.map((event) => event.payload)),
    });
  }

  /**
   * One insert for the batch. If it fails, row by row, so one row the
   * database refuses (an int4 overflow, say) is dropped and logged instead of
   * failing its batch on every redelivery. If every row fails, the database
   * is down: rethrown, the batch stays pending.
   */
  private async write(rows: LlmCallRecorded[]): Promise<void> {
    try {
      await this.prisma.llmCallRecord.createMany({
        data: rows,
        skipDuplicates: true,
      });
      return;
    } catch (batchError) {
      if (rows.length === 1) throw batchError;
      let refused = 0;
      for (const row of rows) {
        try {
          await this.prisma.llmCallRecord.createMany({
            data: [row],
            skipDuplicates: true,
          });
        } catch {
          refused += 1;
        }
      }
      if (refused === rows.length) throw batchError;
      if (refused > 0) {
        this.logger.error(
          `dropped ${refused} llm call row(s) the database refuses: ${batchError instanceof Error ? batchError.message : String(batchError)}`,
        );
      }
    }
  }

  onModuleInit(): void {
    this.consumer.start();
  }

  async onModuleDestroy(): Promise<void> {
    await this.consumer.stop();
  }
}
