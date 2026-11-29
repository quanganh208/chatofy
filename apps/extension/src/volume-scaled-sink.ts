import type { LanguageCode } from '@chatofy/types';
import type { PlaybackSink } from '@chatofy/realtime-client';

/**
 * A sink whose samples are scaled by a volume before they are handed on.
 *
 * For the one path a `GainNode` cannot reach: the user's translated speech
 * relayed into the meeting page, where the page world mixes it into the
 * microphone track the call transmits. That mix happens in another document,
 * behind a message channel the meeting page can also see, so the level is set
 * HERE, on the last samples this extension holds, rather than by sending the
 * page a gain it would have to be trusted to apply.
 *
 * A volume change lands from the next chunk on (a few hundred milliseconds of
 * speech), not mid-chunk. Only ever attenuates: the account's volume is 0..1,
 * so a scaled sample can never clip.
 */
export class VolumeScaledSink implements PlaybackSink {
  constructor(
    private readonly delegate: PlaybackSink,
    private readonly volume: () => number,
  ) {}

  enqueue(turnKey: string, samples: Int16Array, sampleRate: number, lang?: LanguageCode): void {
    this.delegate.enqueue(turnKey, scaled(samples, this.volume()), sampleRate, lang);
  }

  isPlayingTurn(turnKey: string): boolean {
    return this.delegate.isPlayingTurn(turnKey);
  }

  get isPlaying(): boolean {
    return this.delegate.isPlaying;
  }

  stop(): void {
    this.delegate.stop();
  }

  stopTurn(turnKey: string): void {
    this.delegate.stopTurn(turnKey);
  }
}

/** `samples` at `volume`, as a new array: the caller's buffer is never written. */
function scaled(samples: Int16Array, volume: number): Int16Array {
  const gain = Math.min(1, Math.max(0, volume));
  // Full volume is today's level exactly, with no copy.
  if (gain === 1) return samples;
  const out = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i += 1) out[i] = Math.round(samples[i]! * gain);
  return out;
}
