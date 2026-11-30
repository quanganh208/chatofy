import { randomUUID } from 'node:crypto';
import {
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import type { LlmCallEvent } from '@chatofy/ai-providers';
import type { LlmCallRecorded } from '@chatofy/types/internal';

import type { LlmCallScope } from './llm-call-scope';
import {
  currentLlmCallSink,
  setLlmCallSink,
  type LlmCallSinkPort,
} from './llm-call-sink.port';

/** Rows are written at least this often while any are waiting. */
export const LLM_CALL_FLUSH_INTERVAL_MS = 5_000;
/** A batch this large is written at once instead of waiting for the timer. */
export const LLM_CALL_FLUSH_BATCH = 200;
/**
 * The most rows held while the destination is slow or down. Prod runs about
 * 2-5k calls per conversation-hour, so this is minutes of backlog; past it the
 * oldest rows are dropped, and counted, rather than growing the heap.
 */
export const LLM_CALL_BUFFER_CAP = 2_000;

/**
 * Buffers every `LlmCallEvent` as an `LlmCallRecord` row, attributed to the
 * scope it was emitted in, and hands the rows to `write` in batches.
 *
 * Recording a call never adds latency to the request it describes, and
 * nothing here can fail one: `record` only pushes to an array. Each row gets
 * its id here, so a destination that sees a row twice can drop the second.
 *
 * The providers reach the sink through `currentLlmCallSink`, which this class
 * sets for its own lifetime; with no sink set, an event is only logged.
 */
export abstract class BufferedLlmCallSink
  implements LlmCallSinkPort, OnModuleInit, OnModuleDestroy
{
  protected readonly logger = new Logger(this.constructor.name);
  private buffer: LlmCallRecorded[] = [];
  private dropped = 0;
  private flushing: Promise<void> | null = null;
  private timer: NodeJS.Timeout | null = null;
  /** Set while the destination is failing; the timer alone retries then. */
  private backingOff = false;

  /**
   * Write one batch, or reject to drop it. Resolving with rows keeps exactly
   * those for the next flush (a transient outage); everything else in the
   * batch is done.
   */
  protected abstract write(
    batch: LlmCallRecorded[],
  ): Promise<void | { requeue: LlmCallRecorded[] }>;

  onModuleInit(): void {
    this.timer = setInterval(() => {
      void this.flush();
    }, LLM_CALL_FLUSH_INTERVAL_MS);
    // A metrics timer must never be what keeps the process alive.
    this.timer.unref();
    setLlmCallSink(this);
  }

  async onModuleDestroy(): Promise<void> {
    if (currentLlmCallSink() === this) setLlmCallSink(null);
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    await this.flush();
    if (this.buffer.length > 0) {
      this.logger.warn(
        `shutting down with ${this.buffer.length} unsent llm call row(s); they are lost`,
      );
    }
  }

  /** Queue one event. Synchronous and allocation-only; never throws on its own. */
  record(event: LlmCallEvent, scope: LlmCallScope | undefined): void {
    this.buffer.push({
      id: randomUUID(),
      userId: scope?.userId ?? null,
      sessionId: scope?.sessionId ?? null,
      kind: event.kind,
      purpose: event.purpose ?? null,
      host: event.host,
      model: event.model,
      ms: Math.max(0, Math.round(event.ms)),
      ok: event.ok,
      inputTokens: event.inputTokens ?? null,
      outputTokens: event.outputTokens ?? null,
      cachedInputTokens: event.cachedInputTokens ?? null,
      promptHash: event.promptHash,
    });
    this.enforceCap();
    // Not while backing off: a requeued backlog is always a batch, and a
    // flush per recorded call would retry a down destination every call.
    if (this.buffer.length >= LLM_CALL_FLUSH_BATCH && !this.backingOff) {
      void this.flush();
    }
  }

  /**
   * Write everything buffered, one batch at a time. A flush already running is
   * joined rather than raced, so two writers never take the same rows. Resolves
   * once the buffer is empty or a write failed; never rejects.
   */
  flush(): Promise<void> {
    this.flushing ??= this.drain().finally(() => {
      this.flushing = null;
    });
    return this.flushing;
  }

  private enforceCap(): void {
    if (this.buffer.length > LLM_CALL_BUFFER_CAP) {
      const over = this.buffer.length - LLM_CALL_BUFFER_CAP;
      this.buffer.splice(0, over);
      this.dropped += over;
    }
  }

  private async drain(): Promise<void> {
    if (this.dropped > 0) {
      this.logger.warn(
        `llm call buffer full; dropped ${this.dropped} oldest row(s)`,
      );
      this.dropped = 0;
    }
    while (this.buffer.length > 0) {
      const batch = this.buffer.splice(0, LLM_CALL_FLUSH_BATCH);
      let outcome: void | { requeue: LlmCallRecorded[] };
      try {
        outcome = await this.write(batch);
      } catch (err) {
        // Dropped, not re-queued: a destination that rejects this batch would
        // reject it again, and the log line already holds every call.
        this.logger.warn(
          `failed to write ${batch.length} llm call row(s): ${err instanceof Error ? err.message : String(err)}`,
        );
        return;
      }
      if (outcome?.requeue.length) {
        // Back at the front, oldest first, under the same cap; the timer
        // tries again.
        this.buffer.unshift(...outcome.requeue);
        this.enforceCap();
        this.backingOff = true;
        return;
      }
      this.backingOff = false;
    }
  }
}
