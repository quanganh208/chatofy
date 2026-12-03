import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import { randomUUID } from 'node:crypto';
import {
  Inject,
  Injectable,
  Module,
  type OnModuleDestroy,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { SessionsRevoke } from '@chatofy/types/internal';

import {
  REDIS_CLIENT,
  createRedisClient,
  type RedisClient,
} from '../src/libs/redis/redis-client.provider';
import { EventStreamsModule } from '../src/libs/event-streams/event-streams.module';
import { StreamLlmCallSinkModule } from '../src/libs/llm-usage/stream-llm-call-sink.module';
import { currentLlmCallSink } from '../src/libs/llm-usage/llm-call-sink.port';
import {
  EVENT_FIELD,
  StreamPublisher,
  streamKeyFor,
} from '../src/libs/event-streams/stream-publisher';
import {
  StreamConsumer,
  type ConsumedEvent,
  type StreamConsumerOptions,
} from '../src/libs/event-streams/stream-consumer';

const TYPE = 'user.sessions.revoke' as const;
const KEY = streamKeyFor(TYPE);
type Revoke = ConsumedEvent<typeof TYPE>;

/** Polls until `check` holds, so a case waits for the loop instead of sleeping a guess. */
const until = async (check: () => boolean | Promise<boolean>, ms = 3_000) => {
  const deadline = Date.now() + ms;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error('timed out waiting');
    await new Promise((r) => setTimeout(r, 20));
  }
};

describe('Redis stream publisher and consumer (e2e)', () => {
  let redis: RedisClient;
  let publisher: StreamPublisher;
  let group: string;
  const running: StreamConsumer<typeof TYPE>[] = [];

  const consume = (
    handle: (events: Revoke[]) => Promise<void>,
    extra: Partial<StreamConsumerOptions<typeof TYPE>> = {},
  ) => {
    const consumer = new StreamConsumer(redis, {
      type: TYPE,
      group,
      handle,
      blockMs: 100,
      retryDelayMs: 50,
      ...extra,
    });
    consumer.start();
    running.push(consumer);
    return consumer;
  };

  /** -1 until the consumer has created its group. */
  const pendingCount = async () =>
    redis.xPending(KEY, group).then(
      (p) => p.pending,
      () => -1,
    );

  const revoke = (userId: string): SessionsRevoke => ({
    userId,
    occurredAt: new Date().toISOString(),
  });

  beforeAll(async () => {
    redis = createRedisClient(
      process.env.REDIS_URL ?? 'redis://127.0.0.1:6379',
    );
    await until(() => redis.isReady, 5_000);
    publisher = new StreamPublisher(redis);
  });

  beforeEach(async () => {
    group = `test-${randomUUID()}`;
    await redis.del(KEY);
  });

  afterEach(async () => {
    await Promise.all(running.splice(0).map((c) => c.stop()));
  });

  afterAll(async () => {
    await redis.del(KEY);
    redis.destroy();
  });

  it('delivers a published event to the group and acknowledges it', async () => {
    const seen: Revoke[] = [];
    consume(async (events) => {
      seen.push(...events);
    });

    const at = new Date('2026-11-30T10:00:00.000Z');
    const id = await publisher.publish(TYPE, revoke('u1'), at);

    await until(() => seen.length === 1);
    expect(seen[0]).toMatchObject({ id, occurredAt: at });
    expect(seen[0]!.payload.userId).toBe('u1');
    await until(async () => (await pendingCount()) === 0);
  });

  it('reads what was published before the group existed', async () => {
    await publisher.publish(TYPE, revoke('early'));
    const seen: string[] = [];
    consume(async (events) => {
      seen.push(...events.map((e) => e.payload.userId));
    });
    await until(() => seen.includes('early'));
  });

  it('leaves a failed batch pending and redelivers it once idle', async () => {
    let attempts = 0;
    const delivered: string[] = [];
    consume(
      async (events) => {
        attempts += 1;
        if (attempts === 1) throw new Error('database down');
        delivered.push(...events.map((e) => e.id));
      },
      { claimIdleMs: 200 },
    );

    const id = await publisher.publish(TYPE, revoke('u2'));

    await until(() => attempts === 1);
    expect(await pendingCount()).toBe(1);
    await until(() => delivered.length === 1, 5_000);
    expect(delivered).toEqual([id]);
    await until(async () => (await pendingCount()) === 0);
  });

  it('lets a new consumer take over what a dead one left pending', async () => {
    // The first consumer reads the entry and dies before acknowledging it.
    let release: () => void = () => {};
    const crashed = consume(
      () =>
        new Promise<void>((_, reject) => {
          release = () => reject(new Error('process killed'));
        }),
      { consumer: 'crashed' },
    );
    const id = await publisher.publish(TYPE, revoke('u3'));
    await until(async () => (await pendingCount()) === 1);
    release();
    await crashed.stop();

    const taken: string[] = [];
    consume(
      async (events) => {
        taken.push(...events.map((e) => e.id));
      },
      { consumer: 'replacement', claimIdleMs: 100 },
    );
    await until(() => taken.length === 1, 5_000);
    expect(taken).toEqual([id]);
  });

  it('recreates its group after the stream is deleted under it', async () => {
    const seen: string[] = [];
    consume(async (events) => {
      seen.push(...events.map((e) => e.payload.userId));
    });
    await publisher.publish(TYPE, revoke('before'));
    await until(() => seen.includes('before'));

    await redis.del(KEY);
    // Published until the recreated group picks one up: an entry added
    // before the group exists again would be read from 0 anyway.
    await until(async () => {
      await publisher.publish(TYPE, revoke('after'));
      return seen.includes('after');
    }, 5_000);
  });

  it('finishes and acknowledges a batch in hand when stopped', async () => {
    let entered = false;
    let finish: () => void = () => {};
    const done: string[] = [];
    const consumer = consume(async (events) => {
      entered = true;
      await new Promise<void>((resolve) => {
        finish = resolve;
      });
      done.push(...events.map((e) => e.id));
    });
    const id = await publisher.publish(TYPE, revoke('in-hand'));
    await until(() => entered);

    const stopping = consumer.stop();
    finish();
    await stopping;

    expect(done).toEqual([id]);
    expect(await pendingCount()).toBe(0);
  });

  it('gives up on a handler that never returns, leaving its batch pending', async () => {
    let entered = false;
    const consumer = consume(
      () => {
        entered = true;
        return new Promise<void>(() => {});
      },
      { stopTimeoutMs: 200 },
    );
    await publisher.publish(TYPE, revoke('hung'));
    await until(() => entered);

    const started = Date.now();
    await consumer.stop();
    expect(Date.now() - started).toBeLessThan(1_000);
    expect(await pendingCount()).toBe(1);
  });

  it('removes its name from the group on a clean stop', async () => {
    const consumer = consume(async () => {}, { consumer: 'leaving' });
    await publisher.publish(TYPE, revoke('x'));
    await until(async () => (await pendingCount()) === 0);
    await consumer.stop();
    const names = (await redis.xInfoConsumers(KEY, group)).map((c) => c.name);
    expect(names).not.toContain('leaving');
  });

  it('acknowledges a malformed entry without handing it to the handler', async () => {
    const seen: string[] = [];
    consume(async (events) => {
      seen.push(...events.map((e) => e.payload.userId));
    });

    await redis.xAdd(KEY, '*', { [EVENT_FIELD]: 'not json' });
    await redis.xAdd(KEY, '*', {
      [EVENT_FIELD]: JSON.stringify({
        id: randomUUID(),
        type: 'llm-call.recorded',
        occurredAt: new Date().toISOString(),
        payload: {},
      }),
    });
    await publisher.publish(TYPE, revoke('good'));

    await until(() => seen.includes('good'));
    await until(async () => (await pendingCount()) === 0);
    expect(seen).toEqual(['good']);
  });

  it('refuses to publish a payload its schema rejects', async () => {
    await expect(
      publisher.publish(TYPE, { userId: '', occurredAt: 'yesterday' }),
    ).rejects.toThrow();
    expect(await redis.xLen(KEY)).toBe(0);
  });

  it('stops promptly in the middle of a long blocking read', async () => {
    const consumer = consume(async () => {}, { blockMs: 10_000 });
    await until(async () => (await pendingCount()) === 0);
    await new Promise((r) => setTimeout(r, 100));

    const started = Date.now();
    await consumer.stop();
    expect(Date.now() - started).toBeLessThan(1_000);
  });

  it('starts and stops without throwing when Redis is unreachable', async () => {
    const down = createRedisClient('redis://127.0.0.1:1');
    const consumer = new StreamConsumer(down, {
      type: TYPE,
      group,
      handle: async () => {},
      retryDelayMs: 50,
    });
    consumer.start();
    await new Promise((r) => setTimeout(r, 200));
    await consumer.stop();
    await expect(
      new StreamPublisher(down).publish(TYPE, revoke('u4')),
    ).rejects.toThrow();
    down.destroy();
  });

  it('publishes on the way out: the shared connection closes after every onModuleDestroy', async () => {
    // A buffered sink flushes in onModuleDestroy, so the shared connection
    // must outlive that whole phase and still close at the end.
    const outcome: { error?: unknown; id?: string } = {};

    @Injectable()
    class FlushesOnDestroy implements OnModuleDestroy {
      constructor(
        private readonly publisher: StreamPublisher,
        @Inject(REDIS_CLIENT) private readonly client: RedisClient,
      ) {}
      async onModuleDestroy() {
        await until(() => this.client.isReady, 5_000);
        try {
          outcome.id = await this.publisher.publish(TYPE, revoke('last'));
        } catch (err) {
          outcome.error = err;
        }
      }
    }
    // Nested, as a service's sink is in the real app.
    @Module({ imports: [EventStreamsModule], providers: [FlushesOnDestroy] })
    class Flushing {}
    @Module({ imports: [Flushing] })
    class Middle {}
    @Module({ imports: [Middle] })
    class Outer {}

    const moduleRef = await Test.createTestingModule({
      imports: [EventStreamsModule, Outer],
    }).compile();
    const app = moduleRef.createNestApplication({ logger: false });
    await app.init();
    const shared = app.get<RedisClient>(REDIS_CLIENT);
    await app.close();

    expect(outcome.error).toBeUndefined();
    expect(outcome.id).toEqual(expect.any(String));
    expect(await redis.xLen(KEY)).toBe(1);
    expect(shared.isOpen).toBe(false);
  });

  it('flushes LLM calls still buffered at shutdown into the stream', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [StreamLlmCallSinkModule],
    }).compile();
    const app = moduleRef.createNestApplication({ logger: false });
    await app.init();
    await until(() => app.get<RedisClient>(REDIS_CLIENT).isReady, 5_000);

    const promptHash = `shutdown-${randomUUID()}`;
    currentLlmCallSink()!.record(
      {
        kind: 'translate',
        host: 'h',
        model: 'm',
        ms: 1,
        ok: true,
        promptHash,
      },
      { userId: 'u' },
    );
    // Well inside the flush interval: only the shutdown flush can send it.
    await app.close();

    expect(currentLlmCallSink()).toBeNull();
    const entries = await redis.xRange(
      streamKeyFor('llm-call.recorded'),
      '-',
      '+',
    );
    const ours = (entries ?? []).filter((e) =>
      (e.message[EVENT_FIELD] ?? '').includes(promptHash),
    );
    expect(ours).toHaveLength(1);
  });
});
