import { describe, expect, it } from 'vitest';
import { MEETING_START_CUSHION_S, PcmPlaybackQueue } from './pcm-playback-queue.js';

/** Just enough of an `AudioContext` to record where and when each chunk plays. */
function fakeContext() {
  const played: Array<{ node: string; at: number; duration: number }> = [];
  const context = {
    currentTime: 0,
    destination: { name: 'speakers' },
    createBuffer: (_channels: number, length: number, sampleRate: number) => ({
      duration: length / sampleRate,
      getChannelData: () => new Float32Array(length),
    }),
    createBufferSource: () => {
      let node = '';
      const source = {
        buffer: null as { duration: number } | null,
        onended: null as (() => void) | null,
        connect: (target: { name: string }) => {
          node = target.name;
        },
        start: (at: number) => played.push({ node, at, duration: source.buffer!.duration }),
        stop: () => {},
        disconnect: () => {},
      };
      return source;
    },
  };
  return { context: context as unknown as AudioContext, played };
}

const second = (rate: number) => new Int16Array(rate);

describe('PcmPlaybackQueue', () => {
  it('plays into one node when given one', () => {
    const { context, played } = fakeContext();
    const queue = new PcmPlaybackQueue(context);
    queue.enqueue('t1', second(16000), 16000, 'en');
    expect(played.map((p) => p.node)).toEqual(['speakers']);
  });

  it('routes each chunk by its language, on one schedule', () => {
    const { context, played } = fakeContext();
    const nodes: Record<string, { name: string }> = {
      vi: { name: 'vi-gain' },
      en: { name: 'en-gain' },
      '': { name: 'untagged' },
    };
    const queue = new PcmPlaybackQueue(
      context,
      () => {},
      (lang) => nodes[lang ?? ''] as unknown as AudioNode,
    );

    queue.enqueue('t1', second(16000), 16000, 'vi');
    queue.enqueue('t2', second(16000), 16000, 'en');
    queue.enqueue('t3', second(16000), 16000);

    expect(played.map((p) => p.node)).toEqual(['vi-gain', 'en-gain', 'untagged']);
    // Back to back, never overlapping, whichever node each lands in.
    expect(played[1]!.at).toBeCloseTo(played[0]!.at + 1);
    expect(played[2]!.at).toBeCloseTo(played[1]!.at + 1);
  });

  it('buffers more once a turn has run dry twice, and starts the next turn fresh', () => {
    const { context, played } = fakeContext();
    const clock = context as unknown as { currentTime: number };
    const queue = new PcmPlaybackQueue(context);
    const delayAt = (turn: string, now: number) => {
      clock.currentTime = now;
      queue.enqueue(turn, second(16000), 16000);
      return played.at(-1)!.at - now;
    };

    expect(delayAt('t1', 10)).toBeCloseTo(0.06);
    // One dry spell is a pause between clauses: resume at once.
    expect(delayAt('t1', 12)).toBeCloseTo(0.06);
    // A second means synthesis is slower than playback.
    expect(delayAt('t1', 14)).toBeCloseTo(0.5);
    expect(delayAt('t2', 17)).toBeCloseTo(0.06);
  });

  it('does not count a new sentence under the same key as a dry spell', () => {
    const { context, played } = fakeContext();
    const clock = context as unknown as { currentTime: number };
    const queue = new PcmPlaybackQueue(context);
    // A meeting keys every sentence of one speaker the same.
    for (const now of [10, 20, 30, 40]) {
      clock.currentTime = now;
      queue.enqueue('speaker', second(16000), 16000);
      expect(played.at(-1)!.at - now).toBeCloseTo(0.06);
    }
  });

  it('starts speech after the cushion it was given', () => {
    const { context, played } = fakeContext();
    const queue = new PcmPlaybackQueue(context, () => {}, undefined, MEETING_START_CUSHION_S);
    (context as unknown as { currentTime: number }).currentTime = 5;
    queue.enqueue('speaker', second(16000), 16000);
    expect(played[0]!.at).toBeCloseTo(5 + MEETING_START_CUSHION_S);
  });

  it('cushions the first speech in a context whose clock still reads 0', () => {
    const { context, played } = fakeContext();
    const queue = new PcmPlaybackQueue(context);
    queue.enqueue('speaker', second(16000), 16000);
    queue.enqueue('speaker', second(16000), 16000);
    expect(played.map((p) => p.at)).toEqual([0.06, 1.06]);
  });
});
