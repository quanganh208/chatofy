import { Logger } from '@nestjs/common';
import type { LlmCallRecorded } from '@chatofy/types/internal';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { RedisClient } from '../../../libs/redis/redis-client.provider';
import type { PrismaService } from '../../../prisma/prisma.service';
import { LlmCallConsumer } from './llm-call-consumer';

const row = (id: string, inputTokens = 1): LlmCallRecorded => ({
  id,
  userId: null,
  sessionId: null,
  kind: 'translate',
  purpose: null,
  host: 'h',
  model: 'm',
  ms: 1,
  ok: true,
  inputTokens,
  outputTokens: null,
  cachedInputTokens: null,
  promptHash: 'p',
});

/** A table that refuses rows whose inputTokens overflow int4, or everything. */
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
    prisma: { llmCallRecord: { createMany } } as unknown as PrismaService,
    createMany,
    written,
  };
}

/** The consumer's write step, without starting its Redis loop. */
const writeOf = (prisma: PrismaService) => {
  const consumer = new LlmCallConsumer(
    {} as RedisClient,
    prisma,
  ) as unknown as {
    write: (rows: LlmCallRecorded[]) => Promise<void>;
  };
  return consumer.write.bind(consumer);
};

describe('LlmCallConsumer write', () => {
  let error: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    error = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
  });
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

  it('drops only the row the database refuses, and says so', async () => {
    const table = fakeTable();
    await writeOf(table.prisma)([row('a'), row('huge', 2 ** 40), row('b')]);
    expect(table.written).toEqual(['a', 'b']);
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining('dropped 1 llm call row(s)'),
    );
  });

  it('rejects when every row fails, so the batch stays pending', async () => {
    const table = fakeTable(true);
    await expect(writeOf(table.prisma)([row('a'), row('b')])).rejects.toThrow(
      'connection refused',
    );
    await expect(writeOf(table.prisma)([row('c')])).rejects.toThrow(
      'connection refused',
    );
  });
});
