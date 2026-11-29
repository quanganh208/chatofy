import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_MIC_PROCESSING } from '@chatofy/types';
import type { PlaybackSink } from '@chatofy/realtime-client';
import type { LanguagePairSessionDeps } from './language-pair-session';

/**
 * Where one leg's volume is applied: a gain between the local queue and the
 * speakers, and on the samples themselves when the leg's audio goes to the
 * meeting page. Never a gain node on the page path, whose samples leave this
 * document, and never one shared between the legs.
 */

interface CapturedSessionDeps {
  createPlaybackSink: (context: AudioContext, onTurnDrained: (key: string) => void) => PlaybackSink;
}

const sessions: { deps: CapturedSessionDeps; reconfigured: unknown[] }[] = [];

vi.mock('@chatofy/realtime-client', async (importOriginal) => {
  const original = await importOriginal<typeof import('@chatofy/realtime-client')>();
  class FakeConversationSession {
    readonly reconfigured: unknown[] = [];
    constructor(deps: CapturedSessionDeps) {
      sessions.push({ deps, reconfigured: this.reconfigured });
    }
    start() {
      return Promise.resolve();
    }
    stop() {}
    noteEchoHeard() {}
    reconfigure(options: unknown) {
      this.reconfigured.push(options);
    }
  }
  return { ...original, ConversationSession: FakeConversationSession };
});

class FakeGain {
  readonly gain = {
    value: 1,
    ramps: [] as number[],
    setTargetAtTime(value: number) {
      this.ramps.push(value);
    },
  };
  readonly connectedTo: unknown[] = [];
  connect(node: unknown) {
    this.connectedTo.push(node);
  }
}

function fakeContext() {
  const gains: FakeGain[] = [];
  const context = {
    state: 'running' as AudioContextState,
    currentTime: 0,
    sampleRate: 48000,
    destination: { speakers: true },
    createGain: () => {
      const gain = new FakeGain();
      gains.push(gain);
      return gain;
    },
  };
  return { context, gains };
}

function deps(
  context: unknown,
  overrides: Partial<LanguagePairSessionDeps> = {},
): LanguagePairSessionDeps {
  return {
    context: context as AudioContext,
    workletUrl: '/worklet.js',
    settings: {
      languagePair: { source: 'en', target: 'vi' },
      voice: { speak: true, gender: 'female', speed: 1, volume: 1 },
      outboundVoice: { gender: 'male', speed: 1, volume: 1 },
      apiBaseUrl: 'http://api.test',
      reportMetrics: false,
      outbound: false,
      micProcessing: DEFAULT_MIC_PROCESSING,
    },
    accessToken: 'token',
    languagePair: { source: 'en', target: 'vi' },
    input: {} as MediaStream,
    maxInFlight: 3,
    volume: 0.5,
    onServerEvent: () => {},
    onReset: () => {},
    onTurnAbandoned: () => {},
    onError: () => {},
    onBusy: () => {},
    onSounding: () => {},
    onStopped: () => {},
    onLog: () => {},
    ...overrides,
  };
}

beforeEach(() => {
  sessions.length = 0;
});

describe('a leg played on this machine', () => {
  it('plays through one gain at its volume, between the queue and the speakers', async () => {
    const { createLanguagePairSession } = await import('./language-pair-session');
    const { context, gains } = fakeContext();
    const leg = createLanguagePairSession(deps(context));

    const { createPlaybackSink } = sessions[0]!.deps;
    createPlaybackSink(context as unknown as AudioContext, () => {});
    // A reconnect asks again; the leg keeps its one gain.
    createPlaybackSink(context as unknown as AudioContext, () => {});

    expect(gains).toHaveLength(1);
    expect(gains[0]!.gain.value).toBe(0.5);
    expect(gains[0]!.connectedTo).toEqual([context.destination]);

    leg.setVolume(0.2);
    expect(gains[0]!.gain.ramps).toEqual([0.2]);
  });

  it('ignores a volume change once the context is closed', async () => {
    const { createLanguagePairSession } = await import('./language-pair-session');
    const { context, gains } = fakeContext();
    const leg = createLanguagePairSession(deps(context));
    sessions[0]!.deps.createPlaybackSink(context as unknown as AudioContext, () => {});
    context.state = 'closed';

    expect(() => leg.setVolume(0.7)).not.toThrow();
    expect(gains[0]!.gain.ramps).toEqual([]);
  });

  it('hands a voice change to the session as given', async () => {
    const { createLanguagePairSession } = await import('./language-pair-session');
    const { context } = fakeContext();
    const leg = createLanguagePairSession(deps(context));
    const options = {
      languagePair: { source: 'en', target: 'vi' },
      voiceGender: 'male',
      voiceOutput: false,
      speed: 1.25,
    } as const;

    leg.reconfigure(options);

    expect(sessions[0]!.reconfigured).toEqual([options]);
  });
});

describe('a leg sent into the meeting', () => {
  it('builds no gain node and scales the samples it relays', async () => {
    const { createLanguagePairSession } = await import('./language-pair-session');
    const { context, gains } = fakeContext();
    const relayed: Int16Array[] = [];
    const pageSink: PlaybackSink = {
      enqueue: (_key, samples) => relayed.push(samples),
      isPlayingTurn: () => false,
      isPlaying: false,
      stop: () => {},
      stopTurn: () => {},
    };
    const leg = createLanguagePairSession(deps(context, { createSink: () => pageSink }));
    const sink = sessions[0]!.deps.createPlaybackSink(context as unknown as AudioContext, () => {});

    sink.enqueue('turn-1', Int16Array.from([1000, -1000]), 24000);
    leg.setVolume(0.25);
    sink.enqueue('turn-1', Int16Array.from([1000, -1000]), 24000);

    expect(gains).toHaveLength(0);
    expect(relayed.map((chunk) => [...chunk])).toEqual([
      [500, -500],
      [250, -250],
    ]);
  });
});
