/**
 * Where a translate conversation's spoken translation comes out: this phone's
 * speaker, through react-native-audio-api.
 *
 * The shared session hands turns to a `PlaybackSink` one at a time, already in
 * spoken order (`OrderedPlayback` sits above it), so this only schedules gaplessly
 * — which `PcmPlaybackQueue` from `@chatofy/realtime-client` does against the
 * standard Web Audio surface react-native-audio-api implements.
 *
 * One context per TTS sample rate, because a context is pinned to a rate at
 * creation and the speech engine may change it between languages. Only one turn
 * plays at a time, so the queues never overlap.
 *
 * In front of the speaker sits a gain stage per language, as on web: the reader keeps
 * a volume per language, and a two-way reply's frame is the only thing that says which
 * language it is in. An untagged frame (a one-way turn) gets the `''` stage, which
 * speaks the target. A stage reads its volume when it is built and is moved live by
 * `setVolume`.
 */

import { AudioContext, type GainNode } from 'react-native-audio-api';
import { PcmPlaybackQueue, type PlaybackSink } from '@chatofy/realtime-client';
import type { LanguageCode } from '@chatofy/types';

// react-native-audio-api's AudioContext implements the Web Audio surface the queue
// needs, but its TypeScript types are its own. Cast at the single seam here.
type WebAudioContext = ConstructorParameters<typeof PcmPlaybackQueue>[0];

interface RateOutput {
  ctx: AudioContext;
  queue: PcmPlaybackQueue;
  /** One gain stage per language tag, `''` for an untagged frame. */
  gains: Map<string, GainNode>;
}

const clampVolume = (volume: number) => Math.min(1, Math.max(0, volume));

export class NativeTranslateAudioSink implements PlaybackSink {
  private readonly outputs = new Map<number, RateOutput>();

  constructor(
    private readonly onTurnDrained: (turnKey: string) => void,
    /** A language's volume, or the untagged stage's when absent; read as a stage is built. */
    private readonly volumeFor: (language?: LanguageCode) => number = () => 1,
  ) {}

  enqueue(turnKey: string, samples: Int16Array, sampleRate: number, lang?: LanguageCode): void {
    this.outputFor(sampleRate).queue.enqueue(turnKey, samples, sampleRate, lang);
  }

  /** Moves one language's stage (`''` stage when absent) on every open context. */
  setVolume(volume: number, language?: LanguageCode): void {
    for (const { ctx, gains } of this.outputs.values()) {
      const gain = gains.get(language ?? '');
      if (!gain || ctx.state === 'closed') continue;
      // Ramped, not stepped: a step in gain is an audible click on a dragged slider.
      gain.gain.setTargetAtTime(clampVolume(volume), ctx.currentTime, 0.01);
    }
  }

  isPlayingTurn(turnKey: string): boolean {
    for (const { queue } of this.outputs.values()) {
      if (queue.isPlayingTurn(turnKey)) return true;
    }
    return false;
  }

  /**
   * Whether anything is sounding. Only a running context counts: a suspended one
   * (a phone call or Siri took the audio) never ends its queued sounds, and counting
   * them would hold the gate shut on the user's speech from then on.
   */
  get isPlaying(): boolean {
    for (const { ctx, queue } of this.outputs.values()) {
      if (ctx.state === 'running' && queue.isPlaying) return true;
    }
    return false;
  }

  stopTurn(turnKey: string): void {
    for (const { queue } of this.outputs.values()) queue.stopTurn(turnKey);
  }

  /** Stops everything and releases the audio contexts. */
  stop(): void {
    for (const { ctx, queue } of this.outputs.values()) {
      queue.stop();
      void ctx.close();
    }
    this.outputs.clear();
  }

  private outputFor(sampleRate: number): RateOutput {
    const existing = this.outputs.get(sampleRate);
    if (existing) return existing;
    // react-native-audio-api creates the context suspended; without an explicit
    // resume the player never starts.
    const ctx = new AudioContext({ sampleRate });
    void ctx.resume();
    const gains = new Map<string, GainNode>();
    const stageFor = (lang?: LanguageCode) => {
      const key = lang ?? '';
      let gain = gains.get(key);
      if (!gain) {
        gain = ctx.createGain();
        gain.gain.value = clampVolume(this.volumeFor(lang));
        gain.connect(ctx.destination);
        gains.set(key, gain);
      }
      return gain;
    };
    // The queue's destination is typed against the DOM's AudioNode; the library's own
    // node implements that surface, cast at the same seam as the context.
    const queue = new PcmPlaybackQueue(
      ctx as unknown as WebAudioContext,
      this.onTurnDrained,
      stageFor as unknown as (lang?: LanguageCode) => AudioNode,
    );
    const output = { ctx, queue, gains };
    this.outputs.set(sampleRate, output);
    return output;
  }
}
