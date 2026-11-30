import { Module } from '@nestjs/common';
import { BillingPrismaModule } from '../prisma/billing-prisma.module';

import { EventStreamsModule } from '../../../libs/event-streams/event-streams.module';
import { LlmCallConsumer } from './llm-call-consumer';

/**
 * Split billing only: the monolith records its own calls in-process and runs
 * no consumer.
 */
@Module({
  imports: [BillingPrismaModule, EventStreamsModule],
  providers: [LlmCallConsumer],
})
export class LlmCallConsumerModule {}
