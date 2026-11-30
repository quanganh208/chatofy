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
 * Only the rows that did not go out are kept, so a partial outage republishes
 * nothing; a redelivery is still safe, as billing skips duplicate ids. A row
 * its schema rejects is dropped and logged once, since it would be rejected
 * forever.
 */
@Injectable()
export class StreamLlmCallSink extends BufferedLlmCallSink {
  constructor(private readonly publisher: StreamPublisher) {
    super();
  }

  protected async write(
    batch: LlmCallRecorded[],
  ): Promise<void | { requeue: LlmCallRecorded[] }> {
    const results = await Promise.allSettled(
      batch.map((row) => this.publisher.publish('llm-call.recorded', row)),
    );
    let invalid = 0;
    let failed: Error | null = null;
    const unsent: LlmCallRecorded[] = [];
    for (const [i, result] of results.entries()) {
      if (result.status === 'fulfilled') continue;
      // By name: the schema runs in @chatofy/types, whose zod copy need not
      // be this package's, so `instanceof ZodError` can miss it.
      if ((result.reason as Error | undefined)?.name === 'ZodError') {
        invalid += 1;
        continue;
      }
      unsent.push(batch[i]!);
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
      `could not publish ${unsent.length} llm call row(s), keeping them for the next flush: ${failed.message}`,
    );
    return { requeue: unsent };
  }
}
