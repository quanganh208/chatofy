import { hostname } from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';
import { Logger } from '@nestjs/common';
import {
  SERVICE_EVENTS,
  serviceEventEnvelopeSchema,
  type ServiceEventPayload,
  type ServiceEventType,
} from '@chatofy/types/internal';

import type { RedisClient } from '../redis/redis-client.provider';
import { EVENT_FIELD, streamKeyFor } from './stream-publisher';

/** One event, validated, as a handler receives it. */
export interface ConsumedEvent<T extends ServiceEventType> {
  /** The envelope id, unique per published event. */
  id: string;
  occurredAt: Date;
  payload: ServiceEventPayload<T>;
}

export interface StreamConsumerOptions<T extends ServiceEventType> {
  type: T;
  /** The consumer group; one per service that handles this event. */
  group: string;
  /**
   * Handles one batch. Resolving acknowledges the whole batch; rejecting
   * leaves it pending, to be claimed again once idle for `claimIdleMs`. So a
   * handler must be safe to run twice on the same event.
   */
  handle: (events: ConsumedEvent<T>[]) => Promise<void>;
  /** Defaults to `<hostname>-<pid>`, unique per process. */
  consumer?: string;
  batchSize?: number;
  blockMs?: number;
  /**
   * An entry pending this long is taken over, from a crashed consumer or a
   * failed batch. Checked every half of it, so the wait is at most 1.5 ×.
   */
  claimIdleMs?: number;
  /** The pause after a Redis error before the loop tries again. */
  retryDelayMs?: number;
  /** How long `stop()` waits for a batch in progress before closing anyway. */
  stopTimeoutMs?: number;
}

type StreamEntry = { id: string; message: Record<string, string> };

/**
 * Reads one event type as one consumer of a group, until stopped.
 *
 * It holds its own `client.duplicate()` connection: a blocking XREADGROUP on
 * the shared client would stall every other command behind it. The read loop
 * survives Redis outages (it logs and retries), so neither boot nor a running
 * service depends on Redis being up.
 *
 * Delivery is at least once. An entry is acknowledged only after its batch's
 * handler resolved; a crash or a rejection leaves it pending, and it is
 * claimed again, by this process or another one in the group, once it has
 * been idle for `claimIdleMs`. An entry that does not parse, or names the
 * wrong type, is logged and acknowledged: redelivering it would fail the same way.
 */
export class StreamConsumer<T extends ServiceEventType> {
  private readonly logger: Logger;
  private readonly key: string;
  private readonly consumer: string;
  private readonly batchSize: number;
  private readonly blockMs: number;
  private readonly claimIdleMs: number;
  private readonly retryDelayMs: number;
  private readonly stopTimeoutMs: number;

  private connection: RedisClient | null = null;
  private loop: Promise<void> | null = null;
  private stopping = false;
  private reading = false;
  private groupReady = false;

  constructor(
    private readonly shared: RedisClient,
    private readonly options: StreamConsumerOptions<T>,
  ) {
    this.key = streamKeyFor(options.type);
    this.consumer = options.consumer ?? `${hostname()}-${process.pid}`;
    this.batchSize = options.batchSize ?? 100;
    this.blockMs = options.blockMs ?? 2_000;
    this.claimIdleMs = options.claimIdleMs ?? 60_000;
    this.retryDelayMs = options.retryDelayMs ?? 1_000;
    this.stopTimeoutMs = options.stopTimeoutMs ?? 5_000;
    this.logger = new Logger(`StreamConsumer:${options.group}`);
  }

  /** Starts the loop and returns at once; never rejects, even with Redis down. */
  start(): void {
    if (this.loop) return;
    const connection = this.shared.duplicate();
    connection.on('error', (err: Error) => {
      this.logger.warn(`Redis error: ${err.message}`);
    });
    this.connection = connection;
    this.loop = connection
      .connect()
      .then(
        () => undefined,
        (err: Error) =>
          this.logger.warn(`Redis unavailable at start: ${err.message}`),
      )
      .then(() => this.run());
  }

  /**
   * Stops reading, waits for a batch in progress to finish and be
   * acknowledged, then closes the connection. A blocking read, or a connect
   * still waiting for Redis, is cut short rather than waited out; whatever the
   * read would have returned stays in the stream for the next reader.
   */
  async stop(): Promise<void> {
    if (!this.loop || !this.connection) return;
    this.stopping = true;
    // A blocking read, or a connect that never settles while Redis is
    // unreachable, would hold the loop; tearing the socket down ends both.
    // The loop sets `reading` and checks `stopping` in one synchronous step,
    // so either it sees `stopping` or this sees `reading`.
    if (this.reading || !this.connection.isReady) this.destroyConnection();
    // Bounded: a hung handler or a command on a black-holed socket must not
    // hold shutdown. What it had not acknowledged stays pending.
    const stopped = await Promise.race([
      this.loop.then(() => true),
      delay(this.stopTimeoutMs).then(() => false),
    ]);
    if (stopped) await this.leaveGroupIfIdle();
    else
      this.logger.warn(
        `not stopped after ${this.stopTimeoutMs} ms; closing anyway`,
      );
    this.destroyConnection();
  }

  /**
   * Removes this consumer's name from the group when it holds nothing
   * pending, so names do not pile up across restarts. One with pending
   * entries stays: deleting it would drop them.
   */
  private async leaveGroupIfIdle(): Promise<void> {
    // On the shared client: this one's own connection is usually gone by now,
    // cut out of its blocking read, and the shared one closes only after
    // every onModuleDestroy.
    if (!this.shared.isReady || !this.groupReady) return;
    try {
      const mine = await this.shared.xPendingRange(
        this.key,
        this.options.group,
        '-',
        '+',
        1,
        { consumer: this.consumer },
      );
      if (mine.length === 0) {
        await this.shared.xGroupDelConsumer(
          this.key,
          this.options.group,
          this.consumer,
        );
      }
    } catch {
      // Best effort: a stale name costs a line in XINFO, nothing else.
    }
  }

  private destroyConnection(): void {
    try {
      this.connection?.destroy();
    } catch {
      // Already closed.
    }
  }

  private async run(): Promise<void> {
    let nextClaimAt = 0;
    while (!this.stopping) {
      try {
        if (!this.groupReady) await this.ensureGroup();
        if (Date.now() >= nextClaimAt) {
          await this.reclaim();
          // Half the idle threshold, so an abandoned entry waits at most
          // 1.5 × claimIdleMs, not 2 ×.
          nextClaimAt = Date.now() + this.claimIdleMs / 2;
        }
        this.reading = true;
        if (this.stopping) {
          this.reading = false;
          break;
        }
        const read = await this.connection!.xReadGroup(
          this.options.group,
          this.consumer,
          { key: this.key, id: '>' },
          { COUNT: this.batchSize, BLOCK: this.blockMs },
        );
        this.reading = false;
        // Handled even when stopping: stop() waits for a batch in hand, and
        // the connection is still open, since a cut read rejects instead.
        const entries = (read ?? []).flatMap(
          (stream) => (stream?.messages ?? []) as StreamEntry[],
        );
        if (entries.length > 0) await this.process(entries);
      } catch (err) {
        this.reading = false;
        if (this.stopping) break;
        // The stream or the group was deleted under us (a FLUSHALL, a DEL,
        // a Redis that does not persist): recreate it on the next pass.
        if (err instanceof Error && err.message.startsWith('NOGROUP')) {
          this.groupReady = false;
        }
        this.logger.warn(
          `read failed, retrying: ${err instanceof Error ? err.message : String(err)}`,
        );
        await delay(this.retryDelayMs);
      }
    }
  }

  /** From the start of the stream, so nothing published before the first deploy is skipped. */
  private async ensureGroup(): Promise<void> {
    try {
      await this.connection!.xGroupCreate(this.key, this.options.group, '0', {
        MKSTREAM: true,
      });
    } catch (err) {
      if (!(err instanceof Error && err.message.startsWith('BUSYGROUP'))) {
        throw err;
      }
    }
    this.groupReady = true;
  }

  /** Takes over every entry pending longer than `claimIdleMs`, this consumer's own included. */
  private async reclaim(): Promise<void> {
    let cursor = '0-0';
    do {
      const claimed = await this.connection!.xAutoClaim(
        this.key,
        this.options.group,
        this.consumer,
        this.claimIdleMs,
        cursor,
        { COUNT: this.batchSize },
      );
      const entries = claimed.messages.filter(
        (entry): entry is StreamEntry => entry !== null,
      );
      if (entries.length > 0) await this.process(entries);
      cursor = claimed.nextId;
    } while (cursor !== '0-0' && !this.stopping);
  }

  private async process(entries: StreamEntry[]): Promise<void> {
    const events: ConsumedEvent<T>[] = [];
    const valid: string[] = [];
    const invalid: string[] = [];
    for (const entry of entries) {
      const event = this.parse(entry);
      if (event) {
        events.push(event);
        valid.push(entry.id);
      } else {
        invalid.push(entry.id);
      }
    }
    if (invalid.length > 0) {
      this.logger.warn(
        `acknowledging ${invalid.length} malformed entr${invalid.length === 1 ? 'y' : 'ies'} unhandled`,
      );
      await this.connection!.xAck(this.key, this.options.group, invalid);
    }
    if (events.length === 0) return;
    try {
      await this.options.handle(events);
    } catch (err) {
      this.logger.error(
        `handler failed on ${events.length} event(s); left pending for redelivery: ${err instanceof Error ? err.message : String(err)}`,
      );
      return;
    }
    await this.connection!.xAck(this.key, this.options.group, valid);
  }

  private parse(entry: StreamEntry): ConsumedEvent<T> | null {
    try {
      const envelope = serviceEventEnvelopeSchema.parse(
        JSON.parse(entry.message[EVENT_FIELD] ?? ''),
      );
      if (envelope.type !== this.options.type) return null;
      const payload = SERVICE_EVENTS[this.options.type].parse(
        envelope.payload,
      ) as ServiceEventPayload<T>;
      return {
        id: envelope.id,
        occurredAt: new Date(envelope.occurredAt),
        payload,
      };
    } catch {
      return null;
    }
  }
}
