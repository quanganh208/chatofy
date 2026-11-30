import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import {
  SERVICE_EVENTS,
  type ServiceEventEnvelope,
  type ServiceEventPayload,
  type ServiceEventType,
} from '@chatofy/types/internal';

import { REDIS_CLIENT, type RedisClient } from '../redis/redis-client.provider';

/**
 * Entries kept per stream. `~` lets Redis trim at a node boundary, so a
 * stream holds about this many, never far fewer.
 *
 * Acknowledged entries are not deleted, so every stream sits near this size
 * for good: measured at 4.5 MiB per 10k LLM-call entries (456 bytes each), on
 * a prod Redis capped at 256 MiB with `noeviction` that also holds every
 * refresh token. 20k is about 9 MiB, and at 2-5k calls an hour it still
 * covers 4-10 hours of billing being down. Past it the oldest entries are
 * lost even unread: both events are telemetry or best effort (the session
 * revoke is also persisted), never money.
 */
export const EVENT_STREAM_MAXLEN = 20_000;

/** The field of a stream entry that holds the JSON envelope. */
export const EVENT_FIELD = 'event';

/** One stream per event type, so a consumer group reads only what it handles. */
export const streamKeyFor = (type: ServiceEventType): string =>
  `chatofy:events:${type}`;

/**
 * Appends events to their stream.
 *
 * It uses the shared client, whose offline queue is disabled: with Redis down
 * `publish` rejects at once instead of hanging, and the caller decides what a
 * lost event costs. The payload is validated here, so a bad producer fails in
 * its own process rather than poisoning every consumer.
 */
@Injectable()
export class StreamPublisher {
  constructor(@Inject(REDIS_CLIENT) private readonly client: RedisClient) {}

  /** Resolves to the envelope id once Redis has the entry. */
  async publish<T extends ServiceEventType>(
    type: T,
    payload: ServiceEventPayload<T>,
    occurredAt: Date = new Date(),
  ): Promise<string> {
    const envelope: ServiceEventEnvelope = {
      id: randomUUID(),
      type,
      occurredAt: occurredAt.toISOString(),
      payload: SERVICE_EVENTS[type].parse(payload),
    };
    await this.client.xAdd(
      streamKeyFor(type),
      '*',
      { [EVENT_FIELD]: JSON.stringify(envelope) },
      {
        TRIM: {
          strategy: 'MAXLEN',
          strategyModifier: '~',
          threshold: EVENT_STREAM_MAXLEN,
        },
      },
    );
    return envelope.id;
  }
}
