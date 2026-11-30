import { Module } from '@nestjs/common';

import { EventStreamsModule } from '../../../libs/event-streams/event-streams.module';
import { LlmCallConsumer } from './llm-call-consumer';

/**
 * Split billing only: the monolith records its own calls in-process and runs
 * no consumer.
 */
@Module({
  imports: [EventStreamsModule],
  providers: [LlmCallConsumer],
})
export class LlmCallConsumerModule {}
