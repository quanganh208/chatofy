import type { LlmCallRecorded } from '@chatofy/types/internal';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { RedisClient } from '../../../libs/redis/redis-client.provider';
import type { BillingPrismaService } from '../prisma/billing-prisma.service';
import { LlmCallConsumer } from './llm-call-consumer';

const row = (id: string): LlmCallRecorded => ({
  id,
  userId: null,
  sessionId: null,
  kind: 'translate',
  purpose: null,
  host: 'h',
  model: 'm',
  ms: 1,
  ok: true,
  inputTokens: 1,
  outputTokens: null,
  cachedInputTokens: null,
  promptHash: 'p',
});

/** A table that takes every row, or, when down, none. */
function fakeTable(down = false) {
  const written: string[] = [];
  const createMany = vi.fn(async ({ data }: { data: LlmCallRecorded[] }) => {
    if (down) throw new Error('connection refused');
    if (data.some((r) => (r.inputTokens ?? 0) > 2_147_483_647)) {
      throw new Error('integer out of range');
    }
    written.push(...data.map((r) => r.id));
    return { count: data.length };
  });
  return {
    prisma: {
      llmCallRecord: { createMany },
    } as unknown as BillingPrismaService,
    createMany,
    written,
  };
}

/** The consumer's write step, without starting its Redis loop. */
const writeOf = (prisma: BillingPrismaService) => {
  const consumer = new LlmCallConsumer(
    {} as RedisClient,
    prisma,
  ) as unknown as {
    write: (rows: LlmCallRecorded[]) => Promise<void>;
  };
  return consumer.write.bind(consumer);
};

describe('LlmCallConsumer write', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('writes a batch in one insert, skipping duplicates', async () => {
    const table = fakeTable();
    await writeOf(table.prisma)([row('a'), row('b')]);
    expect(table.createMany).toHaveBeenCalledTimes(1);
    expect(table.createMany.mock.calls[0]![0]).toMatchObject({
      skipDuplicates: true,
    });
    expect(table.written).toEqual(['a', 'b']);
  });

  it('rejects on any failure, so the whole batch stays pending', async () => {
    const table = fakeTable(true);
    await expect(writeOf(table.prisma)([row('a'), row('b')])).rejects.toThrow(
      'connection refused',
    );
    expect(table.written).toEqual([]);
  });
});
