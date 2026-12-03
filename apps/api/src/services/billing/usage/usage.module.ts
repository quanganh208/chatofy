import { Module } from '@nestjs/common';
import { BillingPrismaModule } from '../prisma/billing-prisma.module';

import { LlmCallSink } from './prisma-llm-call-sink';

/**
 * Usage metering: what each user's activity costs in paid model calls.
 *
 * Billing owns the rows, so billing's root imports this once. The services that
 * make paid calls depend only on the port in `libs/llm-usage`; in the monolith
 * this sink binds that port for the whole process, and a split service without
 * billing code logs its calls until it is given a sink of its own.
 */
@Module({
  imports: [BillingPrismaModule],
  providers: [LlmCallSink],
  exports: [LlmCallSink],
})
export class UsageModule {}
