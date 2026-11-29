import { describe, expect, it } from 'vitest';
import type { PlaybackSink } from '@chatofy/realtime-client';
import { VolumeScaledSink } from './volume-scaled-sink';

function recordingSink() {
  const chunks: Int16Array[] = [];
  const calls: string[] = [];
  const sink: PlaybackSink = {
    enqueue: (_key, samples) => chunks.push(samples),
    isPlayingTurn: (key) => key === 'live',
    isPlaying: true,
    stop: () => calls.push('stop'),
    stopTurn: (key) => calls.push(`stopTurn:${key}`),
  };
  return { sink, chunks, calls };
}

describe('VolumeScaledSink', () => {
  it('scales each chunk by the volume at the time it is handed on', () => {
    const { sink, chunks } = recordingSink();
    let volume = 0.5;
    const scaled = new VolumeScaledSink(sink, () => volume);
    const samples = Int16Array.from([32767, -32768, 3]);

    scaled.enqueue('t', samples, 24000);
    volume = 0;
    scaled.enqueue('t', samples, 24000);

    expect([...chunks[0]!]).toEqual([16384, -16384, 2]);
    expect([...chunks[1]!].every((sample) => sample === 0)).toBe(true);
    // The caller's buffer is never written.
    expect([...samples]).toEqual([32767, -32768, 3]);
  });

  it('passes full volume through untouched and clamps out-of-range values', () => {
    const { sink, chunks } = recordingSink();
    let volume = 1;
    const scaled = new VolumeScaledSink(sink, () => volume);
    const samples = Int16Array.from([100, -100]);

    scaled.enqueue('t', samples, 24000);
    volume = 4;
    scaled.enqueue('t', samples, 24000);

    expect(chunks[0]).toBe(samples);
    expect(chunks[1]).toBe(samples);
  });

  it('delegates everything else', () => {
    const { sink, calls } = recordingSink();
    const scaled = new VolumeScaledSink(sink, () => 0.5);

    expect(scaled.isPlaying).toBe(true);
    expect(scaled.isPlayingTurn('live')).toBe(true);
    scaled.stopTurn('a');
    scaled.stop();
    expect(calls).toEqual(['stopTurn:a', 'stop']);
  });
});
