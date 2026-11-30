import { Logger } from '@nestjs/common';
import type { LlmCallEvent } from '@chatofy/ai-providers';
import { llmCallRecordedSchema } from '@chatofy/types/internal';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { StreamPublisher } from '../event-streams/stream-publisher';
import { LLM_CALL_BUFFER_CAP } from './buffered-llm-call-sink';
import { StreamLlmCallSink } from './stream-llm-call-sink';

const EVENT: LlmCallEvent = {
  kind: 'translate',
  purpose: 'final',
  host: 'commandcode',
  model: 'm',
  ms: 12,
  ok: true,
  inputTokens: 10,
  outputTokens: 2,
  promptHash: 'abcdef01',
};

/** Validates like the real publisher, then hands the row to `send`. */
function fakePublisher(send = vi.fn(async (_row: unknown) => 'id')) {
  const publish = vi.fn(async (_type: string, row: unknown) => {
    llmCallRecordedSchema.parse(row);
    return send(row);
  });
  return {
    publisher: { publish } as unknown as StreamPublisher,
    publish,
    sent: () =>
      send.mock.calls.map(([row]) => row as { ms: number; id: string }),
  };
}

describe('StreamLlmCallSink', () => {
  let warn: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('publishes each row as llm-call.recorded, with an id of its own', async () => {
    const fake = fakePublisher();
    const sink = new StreamLlmCallSink(fake.publisher);
    sink.record(EVENT, { userId: 'u', sessionId: 's' });
    sink.record(EVENT, undefined);
    await sink.flush();

    expect(fake.publish.mock.calls.map(([type]) => type)).toEqual([
      'llm-call.recorded',
      'llm-call.recorded',
    ]);
    const [a, b] = fake.sent();
    expect(a).toMatchObject({ userId: 'u', sessionId: 's' });
    expect(a!.id).not.toBe(b!.id);
  });

  it('keeps the batch through a Redis outage and sends it, same ids, once Redis is back', async () => {
    const send = vi.fn(async (_row: unknown): Promise<string> => {
      throw new Error('The client is closed');
    });
    const fake = fakePublisher(send);
    const sink = new StreamLlmCallSink(fake.publisher);
    sink.record(EVENT, undefined);

    await expect(sink.flush()).resolves.toBeUndefined();
    const firstId = (send.mock.calls[0]![0] as { id: string }).id;
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('keeping them for the next flush'),
    );

    send.mockImplementation(async () => 'id');
    await sink.flush();
    expect(send).toHaveBeenCalledTimes(2);
    expect((send.mock.calls[1]![0] as { id: string }).id).toBe(firstId);
    // Nothing left: a third flush sends nothing.
    await sink.flush();
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('still holds no more than the cap while Redis stays down, newest kept', async () => {
    const send = vi.fn(async (_row: unknown): Promise<string> => {
      throw new Error('down');
    });
    const fake = fakePublisher(send);
    const sink = new StreamLlmCallSink(fake.publisher);
    for (let i = 0; i < LLM_CALL_BUFFER_CAP + 10; i += 1) {
      sink.record({ ...EVENT, ms: i }, undefined);
    }
    await sink.flush();

    send.mockImplementation(async () => 'id');
    send.mockClear();
    while (send.mock.calls.length < LLM_CALL_BUFFER_CAP) {
      const before = send.mock.calls.length;
      await sink.flush();
      if (send.mock.calls.length === before) break;
    }
    const sent = send.mock.calls.map(([row]) => (row as { ms: number }).ms);
    expect(sent).toHaveLength(LLM_CALL_BUFFER_CAP);
    expect(sent.at(-1)).toBe(LLM_CALL_BUFFER_CAP + 9);
  });

  it('drops a row its schema rejects instead of retrying it forever', async () => {
    const fake = fakePublisher();
    const sink = new StreamLlmCallSink(fake.publisher);
    sink.record({ ...EVENT, kind: '' as LlmCallEvent['kind'] }, undefined);
    sink.record(EVENT, undefined);

    await sink.flush();
    await sink.flush();

    expect(fake.sent()).toHaveLength(1);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining(
        'dropped 1 llm call row(s) the event schema rejects',
      ),
    );
  });
});
