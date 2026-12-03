import { Module } from '@nestjs/common';

import { EventStreamsModule } from '../event-streams/event-streams.module';
import { StreamLlmCallSink } from './stream-llm-call-sink';

/**
 * Binds the LLM call port to the stream, for a split service that makes paid
 * model calls but does not own `LlmCallRecord`. Billing and the monolith bind
 * the Prisma sink (`UsageModule`) instead, never both.
 */
@Module({
  imports: [EventStreamsModule],
  providers: [StreamLlmCallSink],
})
export class StreamLlmCallSinkModule {}
