import { Injectable } from '@nestjs/common';
import type { LlmCallRecorded } from '@chatofy/types/internal';

import { StreamPublisher } from '../event-streams/stream-publisher';
import { BufferedLlmCallSink } from './buffered-llm-call-sink';

/**
 * Publishes LLM call rows as `llm-call.recorded` events, for billing to write:
 * the sink of a split service that does not own the table.
 *
 * A Redis outage keeps the batch for the next flush, under the same cap as
 * the rest of the buffer, because Redis coming back is the normal outcome.
 * Republishing a batch that partly went out is safe: billing inserts on the
 * row id and skips duplicates. A row its schema rejects is dropped and logged,
 * since it would be rejected forever.
 */
@Injectable()
export class StreamLlmCallSink extends BufferedLlmCallSink {
  constructor(private readonly publisher: StreamPublisher) {
    super();
  }

  protected async write(
    batch: LlmCallRecorded[],
  ): Promise<void | { requeue: true }> {
    const results = await Promise.allSettled(
      batch.map((row) => this.publisher.publish('llm-call.recorded', row)),
    );
    let invalid = 0;
    let failed: Error | null = null;
    for (const result of results) {
      if (result.status === 'fulfilled') continue;
      // By name: the schema runs in @chatofy/types, whose zod copy need not
      // be this package's, so `instanceof ZodError` can miss it.
      if ((result.reason as Error | undefined)?.name === 'ZodError') {
        invalid += 1;
      } else
        failed ??=
          result.reason instanceof Error
            ? result.reason
            : new Error(String(result.reason));
    }
    if (invalid > 0) {
      this.logger.warn(
        `dropped ${invalid} llm call row(s) the event schema rejects`,
      );
    }
    if (failed === null) return;
    this.logger.warn(
      `could not publish llm call rows, keeping them for the next flush: ${failed.message}`,
    );
    return { requeue: true };
  }
}
