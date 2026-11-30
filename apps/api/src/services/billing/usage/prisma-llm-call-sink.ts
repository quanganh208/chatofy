import { Injectable } from '@nestjs/common';
import type { LlmCallRecorded } from '@chatofy/types/internal';

import { BillingPrismaService } from '../prisma/billing-prisma.service';
import { BufferedLlmCallSink } from '../../../libs/llm-usage/buffered-llm-call-sink';

/**
 * Writes LLM call rows straight to `LlmCallRecord`: the sink of the process
 * that owns the table (the monolith, and split billing). A failed write is
 * logged and its batch dropped; a database that rejects a batch would reject
 * it again, and the log line already holds every call.
 */
@Injectable()
export class LlmCallSink extends BufferedLlmCallSink {
  constructor(private readonly prisma: BillingPrismaService) {
    super();
  }

  protected async write(batch: LlmCallRecorded[]): Promise<void> {
    await this.prisma.llmCallRecord.createMany({
      data: batch,
      skipDuplicates: true,
    });
  }
}

export {
  LLM_CALL_BUFFER_CAP,
  LLM_CALL_FLUSH_BATCH,
  LLM_CALL_FLUSH_INTERVAL_MS,
} from '../../../libs/llm-usage/buffered-llm-call-sink';
// The pointer the providers read lives with the port, so a service with no
// billing code still compiles `recordLlmCall`; re-exported for the spec.
export {
  currentLlmCallSink,
  setLlmCallSink,
} from '../../../libs/llm-usage/llm-call-sink.port';
