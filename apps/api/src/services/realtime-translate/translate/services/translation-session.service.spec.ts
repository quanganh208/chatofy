import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';
import { BadRequestException, Logger } from '@nestjs/common';
import type {
  AudioFrame,
  LanguageCode,
  ServerEvent,
  SessionOptions,
} from '@chatofy/types';
import { MAX_SAMPLE_RATE } from '@chatofy/types';
import {
  TranslationSessionService,
  type StreamSocket,
} from './translation-session.service';
import {
  LIVE_TRANSLATION_COMMIT_CHARS,
  STT_MIN_SPEECH_MS,
} from '../session/turn-tuning';
import {
  EmptyTranscriptException,
  NoSpeechDetectedException,
  PipelineTranslatorService as RealPipelineTranslatorService,
  SpeechEngineBusyException,
  type PipelineTranslatorService,
  type ResolvedTurnInput,
  type SynthesizeRequest,
  type TranslateTurnInput,
  type TurnLanguageResolver,
} from './pipeline-translator.service';
import type { HeardLanguage } from '../session/turn-language-decision';
import type { AiProvidersFactory } from '../../../../libs/ai-provider-registry/ai-providers.factory';
import { TextTranslationService } from '../../../../libs/text-translation/text-translation.service';
import type { ClientTurnMetrics } from '@chatofy/types';
import type { TurnMetrics, TurnMetricsRecorder } from './turn-metrics.recorder';
import { encodePcm16Wav } from '../audio/wav-codec';
import type { ConfigService } from '@nestjs/config';
import {
  validateEnv,
  type Env,
} from '../../../../libs/common/config/env.schema';
import {
  ProviderAbortedError,
  type TranslationPolishRequest,
  type TranslationPolisher,
} from '@chatofy/ai-providers';
import type { SpeechLanguageSupport } from '../providers/speech-language-support';
import {
  DeclaredLanguageIdentifier,
  type LanguageIdentifier,
} from '../session/language-identifier';
import type { TurnLanguagePlan } from '../session/turn-language-plan';
import { TranslationMeter } from '../../metering/translation-meter';
import { InMemoryCreditLedger } from '../../../../../test/utils/in-memory-credit-ledger';

const SAMPLE_RATE = 16000;
const TTS_SAMPLE_RATE = 24000;

/** Collects everything the service pushed, already parsed back into events. */
class FakeSocket implements StreamSocket {
  readonly events: ServerEvent[] = [];

  send(data: string): void {
    this.events.push(JSON.parse(data) as ServerEvent);
  }

  ofType<T extends ServerEvent['type']>(
    type: T,
  ): Extract<ServerEvent, { type: T }>[] {
    return this.events.filter((e) => e.type === type) as Extract<
      ServerEvent,
      { type: T }
    >[];
  }

  get first(): ServerEvent | undefined {
    return this.events[0];
  }
}

/** WAV of `ms` milliseconds, as the TTS sidecar would return it. */
const ttsWav = (ms: number): Uint8Array =>
  new Uint8Array(
    encodePcm16Wav({
      samples: Buffer.alloc(Math.round((TTS_SAMPLE_RATE * ms) / 1000) * 2),
      sampleRate: TTS_SAMPLE_RATE,
      channels: 1,
    }),
  );

interface Harness {
  service: TranslationSessionService;
  transcribe: Mock;
  translate: Mock;
  /** Fan-out over `translate`; only the split-turn path calls this directly. */
  translateAll: Mock;
  transcribeAndTranslate: Mock;
  embedSpeaker: Mock;
  /** Display restore; resolves undefined (nothing restored) by default. */
  restoreDisplay: Mock;
  /** Transcript corrections; resolves undefined (nothing corrected) by default. */
  correctTranscript: Mock;
  synthesize: Mock;
  /**
   * The streamed synthesis. Resolves null by default — a backend that cannot
   * stream — so every clause-by-clause test keeps exercising that path.
   */
  synthesizeStream: Mock;
  /** Text handed to each synthesis call, in order. */
  synthesized: string[];
  recorded: TurnMetrics[];
  /** Rows the client filed, which the server only relays. */
  recordedClient: ClientTurnMetrics[];
  /**
   * The reason `start()` should refuse a turn on language grounds, or `null` —
   * the shipped default and what every test above this feature assumes.
   */
  languageRefusal: string | null;
  /**
   * Answers `refusal()` per plan when given, overriding `languageRefusal`: for
   * an engine that serves some spoken languages and not others.
   */
  refusalFor?: (plan: {
    spoken: LanguageCode | null;
    voiceOutput?: boolean;
  }) => string | null;
  /**
   * What the STT engine reports it can identify, or `null` when not known —
   * the state every test above this feature runs in.
   */
  identifiable: readonly LanguageCode[] | null;
  /**
   * Decides which language(s) a turn was spoken in. Defaults to
   * `DeclaredLanguageIdentifier` — every test above this feature assumes a
   * single source equal to the pair's declared source.
   */
  identifier: LanguageIdentifier;
  /** The second pass; `null` (the default) leaves every draft standing. */
  polisher?: TranslationPolisher | null;
}

/** A ConfigService over what the schema makes of `values`, for the cost knobs. */
function configFrom(values: Record<string, string>): ConfigService<Env, true> {
  const env = validateEnv({
    DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
    AUTH_JWT_SECRET: 'x'.repeat(32),
    ...values,
  });
  return { get: (key: keyof Env) => env[key] } as unknown as ConfigService<
    Env,
    true
  >;
}

/**
 * The turn as it was before the cost knobs: overlapping guesses, the homophone
 * check on guesses, a live preview every 15 characters. Most tests below were
 * written against that turn, and keep it so each still drives the lane it names.
 */
const TURN_BEFORE_COST_KNOBS: Record<string, string> = {
  TRANSLATE_SPECULATION_OVERLAP: 'on',
  TRANSLATE_SPECULATION_HOMOPHONES: 'on',
  TRANSLATE_LIVE_COMMIT_SCALE: '1',
};

function makeService(
  overrides: Partial<Harness> = {},
  /** Cost knobs as env keys; `null` builds the service with no config at all. */
  costEnv: Record<string, string> | null = TURN_BEFORE_COST_KNOBS,
): Harness {
  const synthesized: string[] = [];
  const recorded: TurnMetrics[] = [];
  const recordedClient: ClientTurnMetrics[] = [];

  const transcribeAndTranslate =
    overrides.transcribeAndTranslate ??
    vi.fn().mockResolvedValue({
      sourceText: 'xin chào',
      translations: { en: 'hello' },
    });

  const synthesize =
    overrides.synthesize ??
    vi.fn((req: SynthesizeRequest) => {
      synthesized.push(req.text);
      // 1s per clause — five 200ms frames, so frame counts stay easy to read.
      return Promise.resolve({ bytes: ttsWav(1000), mimeType: 'audio/wav' });
    });

  const synthesizeStream =
    overrides.synthesizeStream ?? vi.fn().mockResolvedValue(null);

  const embedSpeaker =
    overrides.embedSpeaker ??
    vi.fn().mockResolvedValue({ vector: [0.6, 0.8], dim: 2, speechMs: 1480 });

  const transcribe =
    overrides.transcribe ?? vi.fn().mockResolvedValue({ text: 'xin' });
  const translate = overrides.translate ?? vi.fn().mockResolvedValue('hi');
  const translateAll =
    overrides.translateAll ??
    vi.fn(async ({ targets }: { targets: readonly string[] }) =>
      Object.fromEntries(targets.map((target) => [target, 'hi'])),
    );

  const restoreDisplay =
    overrides.restoreDisplay ?? vi.fn().mockResolvedValue(undefined);
  const correctTranscript =
    overrides.correctTranscript ?? vi.fn().mockResolvedValue(undefined);

  const pipeline = {
    transcribe,
    translate,
    translateAll,
    transcribeAndTranslate,
    // A reused speculation is checked for a leaked script; nothing leaks here.
    retryAdopted: vi.fn(
      async (translated: { translations: Record<string, string> }) =>
        translated.translations,
    ),
    embedSpeaker,
    restoreDisplay,
    correctTranscript,
    synthesize,
    synthesizeStream,
    // The real mapping is the pipeline's; a spec only needs it to throw.
    failSynthesis: (err: unknown) => {
      throw err;
    },
    // No second pass unless a spec asks for one: these specs pin the turn,
    // and the polish is its own spec.
    makeTranslationPolisher: () => overrides.polisher ?? null,
  } as unknown as PipelineTranslatorService;
  const metrics = {
    record: (m: TurnMetrics) => recorded.push(m),
    recordClient: (m: ClientTurnMetrics) => recordedClient.push(m),
  } as unknown as TurnMetricsRecorder;
  const languageRefusal = overrides.languageRefusal ?? null;
  const identifiable = overrides.identifiable ?? null;
  const languageSupport = {
    refusal: overrides.refusalFor ?? (() => languageRefusal),
    identifiable: () => identifiable,
  } as unknown as SpeechLanguageSupport;
  const identifier = overrides.identifier ?? new DeclaredLanguageIdentifier();

  return {
    service: new TranslationSessionService(
      pipeline,
      metrics,
      languageSupport,
      identifier,
      new TranslationMeter(new InMemoryCreditLedger()),
      costEnv === null ? undefined : configFrom(costEnv),
    ),
    transcribe,
    translate,
    translateAll,
    transcribeAndTranslate,
    embedSpeaker,
    restoreDisplay,
    correctTranscript,
    synthesize,
    synthesizeStream,
    synthesized,
    recorded,
    recordedClient,
    languageRefusal,
    identifiable,
    identifier,
  };
}

/** A plausible client row; individual tests override what they care about. */
const clientMetrics = (
  sessionId: string,
  overrides: Partial<ClientTurnMetrics> = {},
): ClientTurnMetrics => ({
  sessionId,
  speechStartedAt: 1_760_000_000_000,
  speechEndedAt: 1_760_000_008_000,
  capturedMs: 7800,
  heldMs: 200,
  cutForced: false,
  outcome: 'played',
  echoEvents: 0,
  ...overrides,
});

const frame = (
  overrides: Partial<AudioFrame> & { sessionId: string },
): AudioFrame => ({
  encoding: 'pcm16',
  sampleRate: SAMPLE_RATE,
  sequence: 0,
  timestamp: 0,
  // 320ms of silence: content is irrelevant against a faked pipeline, but the
  // duration is not. It matches the pre-roll a real client opens a turn with,
  // and a turn opening on less than the recogniser's floor takes a path — no
  // live transcript at all — that no caller can reach.
  //
  // The value this replaced claimed 100ms in a comment and allocated 25ms, and
  // the tests below asserted a live transcript on it for as long as the
  // recogniser was a mock that would decode anything.
  payload: Buffer.alloc(Math.round(SAMPLE_RATE * 2 * 0.32)).toString('base64'),
  ...overrides,
});

/**
 * Open a turn and return the id the server assigned it.
 *
 * Reads the NEWEST `ready` rather than the first. A socket may hold several turns
 * now, so taking `[0]` would hand every caller the id of the turn opened first and
 * quietly make each concurrency test operate on one turn.
 */
function open(
  service: TranslationSessionService,
  socket: FakeSocket,
  turnId?: string,
  /** What the web client sends; absent is the extension and mobile today. */
  streamCommitted?: boolean,
): string {
  const before = socket.ofType('server.session.ready').length;
  service.start(
    socket,
    {
      languagePair: { source: 'vi', target: 'en' },
      voiceGender: 'female',
      streamCommitted,
    },
    turnId,
  );
  const ready = socket.ofType('server.session.ready').at(-1);
  if (!ready || socket.ofType('server.session.ready').length === before) {
    throw new Error('server.session.ready was never sent');
  }
  return ready.sessionId;
}

/** Lets queued promise callbacks run without waiting on a timer. */
const settleMicrotasks = () => new Promise((resolve) => setImmediate(resolve));

/**
 * Opens a turn and gives it TWO reads of growing audio, then returns its id.
 *
 * Two, because a mid-sentence translation now follows settled text, and text
 * settles only where two consecutive reads agree — one read settles nothing and
 * is worth no request. Tests written against the old policy pushed a single
 * frame and expected a guess; they were measuring seconds of speech, and the
 * unit is now characters that have stopped moving.
 *
 * Three seconds a side keeps the turn inside the nine-second read window, which
 * is what makes two reads comparable at all. And the clock is installed BEFORE
 * the turn is opened on purpose: the read scheduler captures the `Date.now`
 * function when it is constructed, so a spy installed later is held by nobody.
 */
async function openTurnWithTwoReads(
  service: TranslationSessionService,
  socket: FakeSocket,
  streamCommitted?: boolean,
): Promise<string> {
  let clock = 1_000_000;
  const spy = vi.spyOn(Date, 'now').mockImplementation(() => clock);
  try {
    const sessionId = open(service, socket, undefined, streamCommitted);
    const read = (sequence: number) =>
      frame({
        sessionId,
        sequence,
        payload: Buffer.alloc(SAMPLE_RATE * 2 * 3).toString('base64'),
      });
    service.pushFrame(socket, read(0));
    await settleMicrotasks();
    await settleMicrotasks();
    clock += 1_000;
    service.pushFrame(socket, read(1));
    await settleMicrotasks();
    await settleMicrotasks();
    return sessionId;
  } finally {
    spy.mockRestore();
  }
}

describe('TranslationSessionService', () => {
  it('answers session.start with a session id', () => {
    const { service } = makeService();
    const socket = new FakeSocket();

    const sessionId = open(service, socket);
    expect(sessionId).toEqual(expect.any(String));
    expect(socket.events).toHaveLength(1);
  });

  it('runs the turn and streams transcript then audio then ended', async () => {
    const { service } = makeService();
    const socket = new FakeSocket();
    const sessionId = open(service, socket);

    service.pushFrame(socket, frame({ sessionId, sequence: 0 }));
    service.pushFrame(socket, frame({ sessionId, sequence: 1 }));
    await service.end(socket);

    expect(socket.events.map((e) => e.type)).toEqual([
      'server.session.ready',
      'server.transcript.final',
      ...Array<string>(5).fill('server.audio.frame'), // 1s at 200ms per frame
      'server.session.ended',
    ]);

    const [segment] = socket.ofType('server.transcript.final');
    expect(segment?.segment).toMatchObject({
      sessionId,
      speakerRole: 'speaker_a',
      sourceText: 'xin chào',
      translations: { en: 'hello' },
      audioUrl: null,
    });
  });

  // A default, single-target turn must produce EXACTLY the segment fields the
  // contract names — no legacy `direction`/`targetText` riding along, and
  // nothing that merely happens to look the same.
  it('emits exactly the language-keyed wire segment', async () => {
    const { service } = makeService();
    const socket = new FakeSocket();
    const sessionId = open(service, socket);
    service.pushFrame(socket, frame({ sessionId }));

    await service.end(socket);

    const [final] = socket.ofType('server.transcript.final');
    expect(final!.segment).toEqual({
      id: final!.segment.id,
      sessionId,
      speakerRole: 'speaker_a',
      sourceLanguages: ['vi'],
      translations: { en: 'hello' },
      sourceText: 'xin chào',
      audioUrl: null,
      createdAt: final!.segment.createdAt,
    });
  });

  // PyAV opens a container, so headerless frames would fail to decode.
  it('hands the pipeline a WAV built from the buffered frames', async () => {
    const seen: TranslateTurnInput[] = [];
    const seenPlans: TurnLanguagePlan[] = [];
    const { service } = makeService({
      transcribeAndTranslate: vi.fn(
        (input: TranslateTurnInput, plan: TurnLanguagePlan) => {
          seen.push(input);
          seenPlans.push(plan);
          return Promise.resolve({
            sourceText: 'xin chào',
            translations: { en: 'hello' },
          });
        },
      ),
    });
    const socket = new FakeSocket();
    const sessionId = open(service, socket);

    service.pushFrame(socket, frame({ sessionId, sequence: 0 }));
    await service.end(socket);

    const input = seen[0];
    expect(input).toBeDefined();
    expect(input?.mimeType).toBe('audio/wav');
    // The plan, not a language field on the input, is what carries which
    // language(s) this turn recognises and translates into.
    expect(seenPlans[0]).toMatchObject({ recognition: 'vi', spoken: 'en' });

    const wav = Buffer.from(input!.audio);
    expect(wav.toString('ascii', 0, 4)).toBe('RIFF');
    expect(wav.readUInt32LE(24)).toBe(SAMPLE_RATE);
  });

  it('emits outbound audio as raw pcm16 with an advancing sequence', async () => {
    const { service } = makeService();
    const socket = new FakeSocket();
    const sessionId = open(service, socket);
    service.pushFrame(socket, frame({ sessionId, sequence: 0 }));
    await service.end(socket);

    const frames = socket.ofType('server.audio.frame').map((e) => e.frame);
    expect(frames.map((f) => f.sequence)).toEqual([0, 1, 2, 3, 4]);
    for (const f of frames) {
      expect(f.encoding).toBe('pcm16');
      expect(f.sampleRate).toBe(TTS_SAMPLE_RATE); // the TTS rate, not the mic rate
      expect(f.sessionId).toBe(sessionId);
    }
    // 200ms of 24 kHz mono 16-bit.
    expect(Buffer.from(frames[0]!.payload, 'base64')).toHaveLength(9600);
  });

  // The measured reason the streaming path exists: audio starts at the first
  // comma instead of the final full stop.
  describe('clause-by-clause synthesis', () => {
    it('synthesizes each clause separately and in order', async () => {
      const { service, synthesized, synthesize } = makeService({
        transcribeAndTranslate: vi.fn().mockResolvedValue({
          sourceText: 'xin chào, cái này giá bao nhiêu?',
          translations: { en: 'Hello, how much does this cost?' },
        }),
      });
      const socket = new FakeSocket();
      const sessionId = open(service, socket);
      service.pushFrame(socket, frame({ sessionId }));

      await service.end(socket);

      expect(synthesized).toEqual(['Hello,', 'how much does this cost?']);
      expect(synthesize).toHaveBeenCalledTimes(2);
    });

    it("speaks every clause in the turn's chosen voice", async () => {
      // A turn split across clauses must not change speaker part-way through,
      // so the gender is asserted on each call rather than only the first.
      const { service, synthesize } = makeService({
        transcribeAndTranslate: vi.fn().mockResolvedValue({
          sourceText: 'xin chào, cái này giá bao nhiêu?',
          translations: { en: 'Hello, how much does this cost?' },
        }),
      });
      const socket = new FakeSocket();
      service.start(socket, {
        languagePair: { source: 'vi', target: 'en' },
        voiceGender: 'male',
      });
      const sessionId = socket.ofType('server.session.ready')[0]!.sessionId;
      service.pushFrame(socket, frame({ sessionId }));

      await service.end(socket);

      expect(synthesize).toHaveBeenCalledTimes(2);
      for (const [req] of synthesize.mock.calls) {
        expect(req).toMatchObject({ voiceGender: 'male' });
      }
    });

    it('pushes the first clause audio before the second is synthesized', async () => {
      // Ordering is the whole point: if the service gathered every clause up
      // front, nothing would reach the client until the last one was done.
      const order: string[] = [];
      const { service } = makeService({
        transcribeAndTranslate: vi.fn().mockResolvedValue({
          sourceText: 'a',
          translations: { en: 'Hello, how are you?' },
        }),
        synthesize: vi.fn((req: SynthesizeRequest) => {
          order.push(`synthesize:${req.text}`);
          return Promise.resolve({ bytes: ttsWav(200), mimeType: 'audio/wav' });
        }),
      });
      // Records when audio reaches the wire, interleaved with the synthesis
      // calls above, so the two orderings can be compared directly.
      class OrderedSocket extends FakeSocket {
        override send(data: string): void {
          const event = JSON.parse(data) as ServerEvent;
          if (event.type === 'server.audio.frame') order.push('audio');
          super.send(data);
        }
      }

      const socket = new OrderedSocket();
      const sessionId = open(service, socket);
      service.pushFrame(socket, frame({ sessionId }));

      await service.end(socket);

      expect(order).toEqual([
        'synthesize:Hello,',
        'audio',
        'synthesize:how are you?',
        'audio',
      ]);
    });

    it('numbers audio frames continuously across clauses', async () => {
      const { service } = makeService({
        transcribeAndTranslate: vi.fn().mockResolvedValue({
          sourceText: 'a',
          translations: { en: 'Hello, how are you?' },
        }),
      });
      const socket = new FakeSocket();
      const sessionId = open(service, socket);
      service.pushFrame(socket, frame({ sessionId }));

      await service.end(socket);

      const sequences = socket
        .ofType('server.audio.frame')
        .map((e) => e.frame.sequence);
      expect(sequences).toEqual([...sequences].sort((a, b) => a - b));
      expect(new Set(sequences).size).toBe(sequences.length);
    });
  });

  // Starting the text half early is worth ~350ms of the latency budget.
  //
  // These tests pass whether or not the saving is real, and for a while it was
  // not: they describe a server that reuses its early work when the byte count
  // has not moved, which it does, while the client streamed the silence after
  // every utterance and moved it on every turn. Passing here says nothing about
  // that. The half that decides it is `sends nothing once the end is
  // suspected` in `packages/realtime-client/src/audio/capture-pump.spec.ts` — if that one goes,
  // these keep passing and the saving quietly disappears again.
  describe('cost knobs', () => {
    it('asks a speculation for no homophone repair by default, and for one with the knob on', () => {
      const plain = makeService({}, {});
      const plainSocket = new FakeSocket();
      plain.service.pushFrame(
        plainSocket,
        frame({ sessionId: open(plain.service, plainSocket) }),
      );
      plain.service.speculate(plainSocket);
      expect(plain.transcribeAndTranslate.mock.calls[0]?.[0]).toMatchObject({
        homophones: false,
        purpose: 'speculation',
      });

      const on = makeService({}, { TRANSLATE_SPECULATION_HOMOPHONES: 'on' });
      const onSocket = new FakeSocket();
      on.service.pushFrame(
        onSocket,
        frame({ sessionId: open(on.service, onSocket) }),
      );
      on.service.speculate(onSocket);
      expect(on.transcribeAndTranslate.mock.calls[0]?.[0]).toMatchObject({
        homophones: true,
      });
    });

    it('by default makes no second guess while the first is in flight, and does with overlap on', () => {
      const never = () => new Promise<never>(() => undefined);
      const run = (costEnv: Record<string, string> | null = {}) => {
        const harness = makeService(
          { transcribeAndTranslate: vi.fn(never) },
          costEnv,
        );
        const socket = new FakeSocket();
        const sessionId = open(harness.service, socket);
        harness.service.pushFrame(socket, frame({ sessionId, sequence: 0 }));
        harness.service.speculate(socket);
        harness.service.pushFrame(socket, frame({ sessionId, sequence: 1 }));
        harness.service.speculate(socket);
        return harness.transcribeAndTranslate.mock.calls.length;
      };

      expect(run()).toBe(1);
      expect(run(null)).toBe(1);
      expect(run({ TRANSLATE_SPECULATION_OVERLAP: 'on' })).toBe(2);
    });

    it('scales the characters a live preview waits for', () => {
      const thresholdFor = (costEnv: Record<string, string> | null = {}) => {
        const { service } = makeService({}, costEnv);
        const socket = new FakeSocket();
        const sessionId = open(service, socket);
        const registry = (
          service as unknown as {
            registry: {
              get(s: FakeSocket, id: string): { liveTranslation: unknown };
            };
          }
        ).registry;
        const trigger = registry.get(socket, sessionId).liveTranslation as {
          commitChars: () => number;
        };
        return trigger.commitChars();
      };

      expect(thresholdFor()).toBe(LIVE_TRANSLATION_COMMIT_CHARS.vi * 3);
      expect(thresholdFor(null)).toBe(LIVE_TRANSLATION_COMMIT_CHARS.vi * 3);
      expect(thresholdFor({ TRANSLATE_LIVE_COMMIT_SCALE: '1' })).toBe(
        LIVE_TRANSLATION_COMMIT_CHARS.vi,
      );
    });
  });

  describe('speculation', () => {
    it('reuses speculated work when no more audio arrived', async () => {
      const { service, transcribeAndTranslate, recorded } = makeService();
      const socket = new FakeSocket();
      const sessionId = open(service, socket);
      service.pushFrame(socket, frame({ sessionId }));

      service.speculate(socket);
      await service.end(socket);

      expect(transcribeAndTranslate).toHaveBeenCalledTimes(1);
      expect(recorded[0]?.speculationUsed).toBe(true);
    });

    it('gives a reused speculation the one script check its final would have had', async () => {
      const { service, transcribeAndTranslate } = makeService();
      const pipeline = (
        service as unknown as { pipeline: PipelineTranslatorService }
      ).pipeline;
      const retryAdopted = vi
        .spyOn(pipeline, 'retryAdopted')
        .mockResolvedValue({ en: 'retried' });
      const socket = new FakeSocket();
      const sessionId = open(service, socket);
      service.pushFrame(socket, frame({ sessionId }));

      service.speculate(socket);
      await service.end(socket);

      // The speculation itself went out with no retry of its own…
      expect(transcribeAndTranslate.mock.calls[0]?.[0]).not.toHaveProperty(
        'scriptRetry',
      );
      // …and adopting it ran the check, with a budget-backed permission.
      expect(retryAdopted).toHaveBeenCalledTimes(1);
      const permission = retryAdopted.mock.calls[0]?.[2].scriptRetry;
      expect(typeof permission?.label).toBe('string');
      expect(permission).toHaveProperty('allow');
      expect(
        socket.ofType('server.transcript.final')[0]!.segment.translations,
      ).toEqual({ en: 'retried' });
    });

    it('lets a final translation retry a leaked script, and a speculation not', async () => {
      const { service, transcribeAndTranslate } = makeService();
      const socket = new FakeSocket();
      const sessionId = open(service, socket);
      service.pushFrame(socket, frame({ sessionId }));
      await service.end(socket);

      const [input] = transcribeAndTranslate.mock.calls[0] as [
        TranslateTurnInput,
      ];
      expect(input.scriptRetry).toHaveProperty('allow', expect.any(Function));
    });

    it('records that the final came from the reused guess, in counts only', async () => {
      const { service, recorded } = makeService();
      const socket = new FakeSocket();
      const sessionId = open(service, socket);
      service.pushFrame(socket, frame({ sessionId }));

      service.speculate(socket);
      await service.end(socket);

      const source = recorded[0]?.finalSource;
      expect(source?.src).toBe('speculation');
      expect(source?.specAtBytes).toBe(source?.bytes);
      expect(source?.chars).toBeGreaterThan(0);
      expect(source?.words).toBeGreaterThan(0);
    });

    it('records a final transcribed at the endpoint as fresh', async () => {
      const { service, recorded } = makeService();
      const socket = new FakeSocket();
      const sessionId = open(service, socket);
      service.pushFrame(socket, frame({ sessionId, sequence: 0 }));
      service.speculate(socket);
      service.pushFrame(socket, frame({ sessionId, sequence: 1 }));
      await service.end(socket);

      expect(recorded[0]?.finalSource?.src).toBe('fresh');
      expect(recorded[0]?.finalSource).not.toHaveProperty('specAtBytes');
    });

    it('discards speculated work when the speaker carried on', async () => {
      const { service, transcribeAndTranslate, recorded } = makeService();
      const socket = new FakeSocket();
      const sessionId = open(service, socket);
      service.pushFrame(socket, frame({ sessionId, sequence: 0 }));

      service.speculate(socket);
      // More speech: the speculation transcribed a different utterance, and no
      // later pause replaced it.
      service.pushFrame(socket, frame({ sessionId, sequence: 1 }));
      await service.end(socket);

      expect(transcribeAndTranslate).toHaveBeenCalledTimes(2);
      expect(recorded[0]?.speculationUsed).toBe(false);
    });

    // The case a single guess per turn could never win: the speaker pauses,
    // carries on, then stops. The first guess is stale by then; the second is
    // the one the endpoint can use.
    it('renews the guess at a later pause, so a turn with two pauses still lands', async () => {
      const { service, transcribeAndTranslate, recorded } = makeService();
      const socket = new FakeSocket();
      const sessionId = open(service, socket);

      service.pushFrame(socket, frame({ sessionId, sequence: 0 }));
      service.speculate(socket); // pause one — superseded below
      service.pushFrame(socket, frame({ sessionId, sequence: 1 }));
      service.speculate(socket); // pause two — this is the one that holds
      await service.end(socket);

      expect(recorded[0]?.speculationUsed).toBe(true);
      expect(recorded[0]?.speculations).toBe(2);
      // Two guesses, no third call at the endpoint: the second was reused.
      expect(transcribeAndTranslate).toHaveBeenCalledTimes(2);
    });

    // Measured before the ladders were split: speculative traffic pushed the
    // shared one past its per-minute ceiling and two live turns fell through to
    // a model that took ten and eighteen seconds. Guesses and endings must not
    // compete for the same model's quota, and neither may reach the slow one.
    it('keeps guesses off the model the ending depends on, and both off the slow one', async () => {
      const { service, transcribeAndTranslate } = makeService();
      const socket = new FakeSocket();
      const sessionId = open(service, socket);

      service.pushFrame(socket, frame({ sessionId, sequence: 0 }));
      service.speculate(socket);
      service.pushFrame(socket, frame({ sessionId, sequence: 1 }));
      await service.end(socket);

      const [guess, ending] = (
        transcribeAndTranslate.mock.calls as Array<[{ models?: string[] }]>
      ).map(([input]) => input.models);
      expect(guess?.[0]).not.toBe(ending?.[0]);
      for (const ladder of [guess, ending]) {
        expect(ladder?.length).toBeGreaterThan(0);
        expect(ladder?.some((model) => model.includes('gemma'))).toBe(false);
      }
    });

    it('does not spend a second request on audio that has not changed', () => {
      const { service, transcribeAndTranslate } = makeService();
      const socket = new FakeSocket();
      const sessionId = open(service, socket);
      service.pushFrame(socket, frame({ sessionId }));

      service.speculate(socket);
      service.speculate(socket);
      service.speculate(socket);

      expect(transcribeAndTranslate).toHaveBeenCalledTimes(1);
    });

    // Each guess is a translation request against a per-model per-minute
    // ceiling, so a client that suspects the end constantly must not be able to
    // spend the quota of one that talks normally.
    it('stops guessing once a turn has spent its cap', () => {
      const { service, transcribeAndTranslate } = makeService();
      const socket = new FakeSocket();
      const sessionId = open(service, socket);

      // Each pause preceded by new audio, so nothing is skipped as unchanged.
      for (let sequence = 0; sequence < 10; sequence += 1) {
        service.pushFrame(socket, frame({ sessionId, sequence }));
        service.speculate(socket);
      }

      expect(transcribeAndTranslate).toHaveBeenCalledTimes(4);
    });

    it('ignores speculation before any audio arrived', () => {
      const { service, transcribeAndTranslate } = makeService();
      const socket = new FakeSocket();
      open(service, socket);

      service.speculate(socket);

      expect(transcribeAndTranslate).not.toHaveBeenCalled();
      expect(socket.ofType('server.error')).toHaveLength(0);
    });

    it('does not surface a discarded speculation failure', async () => {
      // An unobserved rejection would take the process down, and the turn that
      // replaced it succeeded — the client must not hear about the guess.
      const failing = vi
        .fn()
        .mockRejectedValueOnce(new Error('speculation blew up'))
        .mockResolvedValue({
          sourceText: 'xin chào',
          translations: { en: 'hello' },
        });
      const { service } = makeService({ transcribeAndTranslate: failing });
      const socket = new FakeSocket();
      const sessionId = open(service, socket);
      service.pushFrame(socket, frame({ sessionId, sequence: 0 }));

      service.speculate(socket);
      service.pushFrame(socket, frame({ sessionId, sequence: 1 }));
      await service.end(socket);

      expect(socket.ofType('server.error')).toHaveLength(0);
      expect(socket.ofType('server.session.ended')[0]?.reason).toBe(
        'completed',
      );
    });
  });

  // The point of the feature: something on screen while the sentence is still
  // being said, rather than a still page and then everything at once.
  describe('live transcript', () => {
    /** Let the fire-and-forget read settle without reaching for timers. */
    const settle = () => new Promise((resolve) => setImmediate(resolve));

    it("locks a two-way turn's live preview once confidence and speech length reach the lock bar", async () => {
      const reads = [
        {
          text: 'hello',
          heard: { language: 'en', confidence: 0.95, speechMs: 900 },
        },
        {
          text: 'hello there',
          heard: { language: 'en', confidence: 0.95, speechMs: 1600 },
        },
        { text: 'hello there friend' },
      ];
      const transcribe = vi.fn(
        async () => reads.shift() ?? { text: 'hello there friend' },
      );
      const translate = vi.fn().mockResolvedValue('xin chào');
      const { service } = makeService({
        transcribe,
        translate,
        identifiable: ['vi', 'en'],
      });
      const socket = new FakeSocket();
      // The preview re-reads at most every 300ms; the clock is moved past
      // that between frames so each frame gets its own read.
      vi.useFakeTimers({ toFake: ['Date'] });
      try {
        service.start(socket, {
          languagePair: { source: 'vi', target: 'en' },
          voiceGender: 'female',
          twoWay: true,
        });
        const sessionId = socket.ofType('server.session.ready')[0]!.sessionId;
        for (let sequence = 0; sequence < 3; sequence += 1) {
          vi.setSystemTime(Date.now() + 400);
          service.pushFrame(
            socket,
            frame({ sessionId, sequence, timestamp: sequence * 320 }),
          );
          await settle();
        }
      } finally {
        vi.useRealTimers();
      }
      expect(transcribe).toHaveBeenCalledTimes(3);

      const partials = socket.ofType('server.transcript.partial');
      // Held while unsure: text, but no language.
      expect(partials[0]).not.toHaveProperty('language');
      expect(partials.slice(1).map((p) => p.language)).toEqual(
        partials.slice(1).map(() => 'en'),
      );
      // Once locked, each re-read reads English alone.
      const calls = transcribe.mock.calls as unknown as [
        { language: string; candidates?: unknown },
      ][];
      expect(calls.at(-1)![0]).toMatchObject({ language: 'en' });
      expect(calls.at(-1)![0].candidates).toBeUndefined();
      // And nothing was translated before the lock, into the wrong side.
      for (const [request] of translate.mock.calls as [
        { source: string; target: string },
      ][]) {
        expect(request).toMatchObject({ source: 'en', target: 'vi' });
      }
    });

    it('labels no partial of a declared turn with a language', async () => {
      const transcribe = vi.fn(async () => ({ text: 'hello there' }));
      const { service } = makeService({
        transcribe,
        identifiable: ['vi', 'en'],
      });
      const socket = new FakeSocket();
      vi.useFakeTimers({ toFake: ['Date'] });
      try {
        service.start(socket, {
          languagePair: { source: 'vi', target: 'en' },
          voiceGender: 'female',
        });
        const sessionId = socket.ofType('server.session.ready')[0]!.sessionId;
        for (let sequence = 0; sequence < 2; sequence += 1) {
          vi.setSystemTime(Date.now() + 400);
          service.pushFrame(
            socket,
            frame({ sessionId, sequence, timestamp: sequence * 320 }),
          );
          await settle();
        }
      } finally {
        vi.useRealTimers();
      }

      // The declared source is what the user picked, not what was heard.
      const partials = socket.ofType('server.transcript.partial');
      expect(partials.length).toBeGreaterThan(0);
      for (const partial of partials)
        expect(partial).not.toHaveProperty('language');
    });

    /** A detect turn whose preview reads `reads` in turn, over three frames. */
    const previewDetectTurn = async (
      target: LanguageCode,
      language: LanguageCode,
    ) => {
      // Locked on the first read; the next ones settle well past the
      // characters a live translation waits for.
      const said = 'hello there my friend how are you doing today';
      const reads = [3, 5, 7, 9].map((words) => ({
        text: said.split(' ').slice(0, words).join(' '),
        heard: { language, confidence: 0.95, speechMs: 2000 },
      }));
      const transcribe = vi.fn(async () => reads.shift() ?? { text: said });
      const translate = vi.fn().mockResolvedValue('xin chào');
      const { service } = makeService({
        transcribe,
        translate,
        identifiable: ['vi', 'en'],
      });
      const socket = new FakeSocket();
      vi.useFakeTimers({ toFake: ['Date'] });
      try {
        service.start(socket, {
          languagePair: { source: 'detect', target },
          voiceGender: 'female',
        });
        const sessionId = socket.ofType('server.session.ready')[0]!.sessionId;
        for (let sequence = 0; sequence < 5; sequence += 1) {
          vi.setSystemTime(Date.now() + 400);
          service.pushFrame(
            socket,
            frame({ sessionId, sequence, timestamp: sequence * 320 }),
          );
          await settle();
          await settle();
        }
      } finally {
        vi.useRealTimers();
      }
      return { socket, translate };
    };

    it('previews a detect turn heard in another language as a translation into the target', async () => {
      const { socket, translate } = await previewDetectTurn('vi', 'en');

      expect(socket.ofType('server.transcript.partial').at(-1)).toMatchObject({
        language: 'en',
      });
      expect(translate).toHaveBeenCalled();
      for (const [request] of translate.mock.calls as [
        { source: string; target: string },
      ][]) {
        expect(request).toMatchObject({ source: 'en', target: 'vi' });
      }
    });

    it('previews a detect turn heard in its target as transcript alone', async () => {
      const { socket, translate } = await previewDetectTurn('en', 'en');

      expect(socket.ofType('server.transcript.partial').at(-1)).toMatchObject({
        language: 'en',
      });
      expect(translate).not.toHaveBeenCalled();
    });

    it('shows what has been said so far, while the turn is still open', async () => {
      const { service, transcribe } = makeService({
        transcribe: vi.fn().mockResolvedValue({ text: 'xin chào tôi muốn' }),
      });
      const socket = new FakeSocket();
      const sessionId = open(service, socket);

      service.pushFrame(socket, frame({ sessionId }));
      await settle();

      expect(transcribe).toHaveBeenCalledTimes(1);
      expect(socket.ofType('server.transcript.partial')[0]).toMatchObject({
        text: 'xin chào tôi muốn',
        speaker: 'speaker_a',
        languagePair: { source: 'vi', target: 'en' },
      });
    });

    // A read that lands after the turn has been answered would put a half
    // sentence back on screen underneath the finished translation.
    it('says nothing once the turn has moved on', async () => {
      let release!: (result: { text: string }) => void;
      const transcribe = vi.fn(
        () => new Promise<{ text: string }>((resolve) => (release = resolve)),
      );
      const { service } = makeService({ transcribe });
      const socket = new FakeSocket();
      const sessionId = open(service, socket);

      service.pushFrame(socket, frame({ sessionId }));
      await service.end(socket);
      release({ text: 'xin chào' });
      await settle();

      expect(socket.ofType('server.transcript.partial')).toHaveLength(0);
    });

    // The live transcript is a courtesy; the turn is answered by `end()` either
    // way. A recogniser that stumbles must not interrupt someone mid-sentence.
    it('keeps a failed read to itself', async () => {
      const { service } = makeService({
        transcribe: vi.fn().mockRejectedValue(new Error('sidecar down')),
      });
      const socket = new FakeSocket();
      const sessionId = open(service, socket);

      service.pushFrame(socket, frame({ sessionId }));
      await settle();

      expect(socket.ofType('server.error')).toHaveLength(0);
      expect(socket.ofType('server.transcript.partial')).toHaveLength(0);
    });

    it('stays quiet when the recogniser heard nothing yet', async () => {
      const { service } = makeService({
        transcribe: vi.fn().mockResolvedValue({ text: '   ' }),
      });
      const socket = new FakeSocket();
      const sessionId = open(service, socket);

      service.pushFrame(socket, frame({ sessionId }));
      await settle();

      expect(socket.ofType('server.transcript.partial')).toHaveLength(0);
    });

    // One read, ONE event. The two describe the same reading and disagree about
    // it on a turn's first one: the delta says nothing has settled, while
    // `partial` carries no settled marker at all and a client reading an absent
    // marker as "all of it is settled" — which is what keeps an un-upgraded
    // client working — draws the opening words in settled colour until the delta
    // corrects them. Sending both cost exactly one mis-coloured frame per turn.
    it('sends a client that asked for settled text the delta instead of the partial', async () => {
      const { service } = makeService({
        transcribe: vi.fn().mockResolvedValue({ text: 'xin chào tôi muốn' }),
      });
      const socket = new FakeSocket();
      const sessionId = open(service, socket, undefined, true);

      service.pushFrame(socket, frame({ sessionId }));
      await settle();

      expect(socket.ofType('server.transcript.partial')).toHaveLength(0);
      expect(socket.ofType('server.transcript.delta')[0]).toMatchObject({
        // Nothing settles on a first read — settling needs two to agree.
        committed: '',
        pending: 'xin chào tôi muốn',
        speaker: 'speaker_a',
        languagePair: { source: 'vi', target: 'en' },
      });
    });

    // The other half of the same rule, and the one that keeps the extension and
    // mobile exactly as they were: they do not send the flag, so they still get
    // `partial` and never see an event type their union cannot parse.
    it('still sends the partial to a client that did not ask', async () => {
      const { service } = makeService({
        transcribe: vi.fn().mockResolvedValue({ text: 'xin chào tôi muốn' }),
      });
      const socket = new FakeSocket();
      const sessionId = open(service, socket);

      service.pushFrame(socket, frame({ sessionId }));
      await settle();

      expect(socket.ofType('server.transcript.delta')).toHaveLength(0);
      expect(socket.ofType('server.transcript.partial')).toHaveLength(1);
    });

    // A client that leaves mid-sentence stops sending frames, and the reading
    // stops with it — there is no timer left running over a dead session.
    it('reads nothing more once the client has gone', async () => {
      const { service, transcribe } = makeService();
      const socket = new FakeSocket();
      const sessionId = open(service, socket);

      service.pushFrame(socket, frame({ sessionId, sequence: 0 }));
      await settle();
      const readsBefore = transcribe.mock.calls.length;

      service.disconnect(socket);
      service.pushFrame(socket, frame({ sessionId, sequence: 1 }));
      await settle();

      expect(transcribe.mock.calls.length).toBe(readsBefore);
    });
  });

  // Long turns only: a short one has its real translation on screen sooner
  // than a guess would be worth reading, and each guess is a metered request.
  describe('live translation', () => {
    const settle = () => new Promise((resolve) => setImmediate(resolve));
    /** Frame carrying `seconds` of 16 kHz mono PCM16. */
    const secondsOfAudio = (sessionId: string, seconds: number, sequence = 0) =>
      frame({
        sessionId,
        sequence,
        payload: Buffer.alloc(SAMPLE_RATE * 2 * seconds).toString('base64'),
      });

    it('translates a turn that has run long enough to be worth guessing at', async () => {
      const transcribe = vi
        .fn()
        .mockResolvedValue({ text: 'hôm qua tôi có đặt phòng' });
      const { service, translate } = makeService({
        transcribe,
        translate: vi.fn().mockResolvedValue('yesterday I booked a room'),
      });
      const socket = new FakeSocket();

      await openTurnWithTwoReads(service, socket);

      expect(transcribe).toHaveBeenCalledTimes(2);
      expect(translate).toHaveBeenCalledTimes(1);
      expect(socket.ofType('server.translation.partial')[0]).toMatchObject({
        text: 'yesterday I booked a room',
        languagePair: { source: 'vi', target: 'en' },
      });
    });

    // The pieces are an addition to the finished guess, never a replacement:
    // a client may ignore them and still see the whole translation.
    it('sends the translation in pieces as it is written', async () => {
      const { service } = makeService({
        transcribe: vi
          .fn()
          .mockResolvedValue({ text: 'hôm qua tôi có đặt phòng' }),
        translate: vi
          .fn()
          .mockImplementation(
            (req: {
              onChunk?: (delta: string, restart: boolean) => void;
            }): Promise<string> => {
              req.onChunk?.('yesterday ', true);
              req.onChunk?.('I booked a room', false);
              return Promise.resolve('yesterday I booked a room');
            },
          ),
      });
      const socket = new FakeSocket();

      await openTurnWithTwoReads(service, socket, true);

      const deltas = socket.ofType('server.translation.delta');
      expect(deltas.map((d) => (d as { delta: string }).delta)).toEqual([
        'yesterday ',
        'I booked a room',
      ]);
      // One translation, so one label — a client appends rather than restarts.
      const labels = new Set(
        deltas.map((d) => (d as { generation: number }).generation),
      );
      expect(labels.size).toBe(1);
      expect(socket.ofType('server.translation.partial')[0]).toMatchObject({
        text: 'yesterday I booked a room',
      });
    });

    // A provider may abandon one key and retry on another. What it already
    // showed belongs to the attempt that failed, and only a new label tells the
    // client to drop it instead of appending to it.
    it('relabels the pieces when the provider starts an attempt over', async () => {
      const { service } = makeService({
        transcribe: vi
          .fn()
          .mockResolvedValue({ text: 'hôm qua tôi có đặt phòng' }),
        translate: vi
          .fn()
          .mockImplementation(
            (req: {
              onChunk?: (delta: string, restart: boolean) => void;
            }): Promise<string> => {
              req.onChunk?.('yester', true);
              req.onChunk?.('yesterday I booked', true);
              return Promise.resolve('yesterday I booked a room');
            },
          ),
      });
      const socket = new FakeSocket();

      await openTurnWithTwoReads(service, socket, true);

      const labels = socket
        .ofType('server.translation.delta')
        .map((d) => (d as { generation: number }).generation);
      expect(labels).toHaveLength(2);
      expect(labels[0]).not.toBe(labels[1]);
    });

    // Refusing to SHOW the finished translation of a sentence that was taken
    // back is only half the job once its pieces are already on screen: those
    // describe the same retracted words, and nothing about them expires. The
    // next translation would eventually relabel them, but that is a Gemini
    // round-trip away.
    it('takes the pieces back when the sentence they translated was corrected', async () => {
      let release!: (text: string) => void;
      // Two agreeing reads settle the first sentence and pay for a translation;
      // two more agree on a different one, which REPLACES what had settled. The
      // translation in flight now describes words nobody said.
      const readings = [
        'hôm qua tôi có đặt phòng',
        'hôm qua tôi có đặt phòng',
        'chiều nay tôi rất vui vì trời đẹp',
        'chiều nay tôi rất vui vì trời đẹp',
      ];
      let read = 0;
      const { service, translate } = makeService({
        transcribe: vi.fn(() =>
          Promise.resolve({ text: readings[read++] ?? '' }),
        ),
        translate: vi
          .fn()
          .mockImplementation(
            (req: {
              onChunk?: (delta: string, restart: boolean) => void;
            }): Promise<string> => {
              req.onChunk?.('yesterday I booked a room', true);
              return new Promise<string>((resolve) => (release = resolve));
            },
          ),
      });
      const socket = new FakeSocket();

      // Two seconds a read keeps four of them inside the nine-second window,
      // which is the condition under which settling means anything at all.
      let clock = 1_000_000;
      const spy = vi.spyOn(Date, 'now').mockImplementation(() => clock);
      try {
        const sessionId = open(service, socket, undefined, true);
        for (let sequence = 0; sequence < readings.length; sequence += 1) {
          service.pushFrame(socket, secondsOfAudio(sessionId, 2, sequence));
          await settle();
          await settle();
          clock += 1_000;
        }
      } finally {
        spy.mockRestore();
      }

      // One request: the correction cannot buy a second while the first is in
      // the air, which is precisely why the first one's pieces need withdrawing.
      expect(translate).toHaveBeenCalledTimes(1);
      const shown = socket.ofType('server.translation.delta');
      expect(shown).toHaveLength(1);

      release('yesterday I booked a room');
      await settle();

      const withdrawn = socket.ofType('server.translation.delta');
      expect(withdrawn).toHaveLength(2);
      // An empty piece under a fresh label is how this protocol already says
      // "what you are showing belongs to something abandoned".
      expect(withdrawn[1]).toMatchObject({ delta: '' });
      expect(withdrawn[1]!.generation).not.toBe(withdrawn[0]!.generation);
      // And the finished text of that same retracted sentence never lands.
      expect(socket.ofType('server.translation.partial')).toHaveLength(0);
    });

    // The guard for a tab opened before these events existed. Server events are
    // parsed against a strict union, so an unknown type reaches the user as an
    // error — once per piece of every translation. The extension and mobile do
    // not send the flag, and this is what keeps the plan's promise not to touch
    // them.
    it('sends no pieces to a client that did not ask for them', async () => {
      const { service } = makeService({
        transcribe: vi
          .fn()
          .mockResolvedValue({ text: 'hôm qua tôi có đặt phòng' }),
        translate: vi
          .fn()
          .mockImplementation(
            (req: {
              onChunk?: (delta: string, restart: boolean) => void;
            }): Promise<string> => {
              req.onChunk?.('yesterday ', true);
              return Promise.resolve('yesterday I booked a room');
            },
          ),
      });
      const socket = new FakeSocket();

      await openTurnWithTwoReads(service, socket);

      expect(socket.ofType('server.translation.delta')).toHaveLength(0);
      // And it still gets the finished translation, so it loses only smoothness.
      expect(socket.ofType('server.translation.partial')).toHaveLength(1);
    });

    it('leaves a short turn to its own ending', async () => {
      const { service, translate } = makeService({
        transcribe: vi.fn().mockResolvedValue({ text: 'xin chào' }),
      });
      const socket = new FakeSocket();
      const sessionId = open(service, socket);

      service.pushFrame(socket, secondsOfAudio(sessionId, 1));
      await settle();
      await settle();

      expect(translate).not.toHaveBeenCalled();
      expect(socket.ofType('server.translation.partial')).toHaveLength(0);
    });

    // The sentence is unfinished, so the guess can be wrong. Wrong text is
    // replaced silently; wrong speech cannot be taken back.
    it('never speaks a guess aloud', async () => {
      const { service, synthesize } = makeService({
        transcribe: vi
          .fn()
          .mockResolvedValue({ text: 'hôm qua tôi có đặt phòng' }),
        translate: vi.fn().mockResolvedValue('yesterday I booked a room'),
      });
      const socket = new FakeSocket();
      const sessionId = open(service, socket);

      service.pushFrame(socket, secondsOfAudio(sessionId, 5));
      await settle();
      await settle();

      expect(synthesize).not.toHaveBeenCalled();
      expect(socket.ofType('server.audio.frame')).toHaveLength(0);
    });

    // Its model has no fallback by design: a rate limit here must cost the
    // guess, never the answer the speaker is waiting for.
    it('says nothing when its model is unavailable', async () => {
      const { service } = makeService({
        transcribe: vi
          .fn()
          .mockResolvedValue({ text: 'hôm qua tôi có đặt phòng' }),
        translate: vi.fn().mockRejectedValue(new Error('rate limited')),
      });
      const socket = new FakeSocket();
      const sessionId = open(service, socket);

      service.pushFrame(socket, secondsOfAudio(sessionId, 5));
      await settle();
      await settle();

      expect(socket.ofType('server.error')).toHaveLength(0);
      expect(socket.ofType('server.translation.partial')).toHaveLength(0);
    });

    it('keeps guesses off the model the ending depends on', async () => {
      const { service, translate } = makeService({
        transcribe: vi
          .fn()
          .mockResolvedValue({ text: 'hôm qua tôi có đặt phòng' }),
        translate: vi.fn().mockResolvedValue('yesterday'),
      });
      const socket = new FakeSocket();
      await openTurnWithTwoReads(service, socket);

      const [request] = translate.mock.calls[0] as [{ models?: string[] }];
      expect(request.models).toEqual(['gemini-3.5-flash-lite']);
    });
  });

  describe('turn metrics', () => {
    it('records the timings a latency table is built from', async () => {
      const { service, recorded } = makeService({
        transcribeAndTranslate: vi.fn().mockResolvedValue({
          sourceText: 'xin chào',
          translations: { en: 'Hello, how are you?' },
        }),
      });
      const socket = new FakeSocket();
      const sessionId = open(service, socket);
      service.pushFrame(socket, frame({ sessionId }));

      await service.end(socket);

      expect(recorded).toHaveLength(1);
      expect(recorded[0]).toMatchObject({
        sessionId,
        languagePair: { source: 'vi', target: 'en' },
        inputSampleRate: SAMPLE_RATE,
        targetChars: 'Hello, how are you?'.length,
        clauses: 2,
        speculationUsed: false,
      });
      expect(recorded[0]?.firstAudioAtMs).toBeGreaterThanOrEqual(
        recorded[0]!.translatedAtMs,
      );
      expect(recorded[0]?.lastAudioAtMs).toBeGreaterThanOrEqual(
        recorded[0]!.firstAudioAtMs,
      );
    });

    // A table built only from successes cannot tell "no failures" from
    // "failures never written down".
    it('records a failed turn too, flagged as incomplete', async () => {
      const { service, recorded } = makeService({
        transcribeAndTranslate: vi
          .fn()
          .mockRejectedValue(new BadRequestException('No speech detected')),
      });
      const socket = new FakeSocket();
      const sessionId = open(service, socket);
      service.pushFrame(socket, frame({ sessionId }));

      await service.end(socket);

      expect(recorded).toHaveLength(1);
      expect(recorded[0]).toMatchObject({ completed: false, clauses: 0 });
    });

    it('flags a completed turn', async () => {
      const { service, recorded } = makeService();
      const socket = new FakeSocket();
      const sessionId = open(service, socket);
      service.pushFrame(socket, frame({ sessionId }));

      await service.end(socket);

      expect(recorded[0]?.completed).toBe(true);
    });

    // The head start showed up in firstAudioAtMs while the requests that bought
    // it sat in no column at all. A saving reported without its bill is the one
    // number a latency table must not print.
    it('bills the turn for the live translations it spent', async () => {
      const { service, recorded, translate } = makeService({
        transcribe: vi
          .fn()
          .mockResolvedValue({ text: 'hôm qua tôi có đặt phòng' }),
        translate: vi.fn().mockResolvedValue('yesterday I booked a room'),
      });
      const socket = new FakeSocket();
      await openTurnWithTwoReads(service, socket);
      expect(translate).toHaveBeenCalledTimes(1);

      await service.end(socket);

      expect(recorded[0]?.liveTranslations).toBe(1);
    });

    // The verdict is taken before the pipeline is awaited, so a turn that dies
    // in the await still reports it. Marking it afterwards instead reads as
    // "this turn never used a guess" on exactly the turns that did.
    it('reports a reused guess even when that guess is what failed', async () => {
      const { service, recorded } = makeService({
        transcribeAndTranslate: vi
          .fn()
          .mockRejectedValue(new BadRequestException('No speech detected')),
      });
      const socket = new FakeSocket();
      const sessionId = open(service, socket);
      service.pushFrame(socket, frame({ sessionId }));

      service.speculate(socket); // the guess is in flight, and will reject
      await service.end(socket); // and no further audio arrived, so it is reused

      expect(recorded).toHaveLength(1);
      expect(recorded[0]).toMatchObject({
        completed: false,
        speculationUsed: true,
      });
    });

    describe('stage timings', () => {
      /** A pipeline that reports its stages and moves the clock between them. */
      const timedPipeline = (clock: { t: number }) =>
        vi.fn(
          async (input: {
            onStage?: (stage: string, durationMs?: number) => void;
          }) => {
            input.onStage?.('sttDone');
            clock.t += 100;
            input.onStage?.('mtDone');
            clock.t += 50;
            input.onStage?.('translationsReady');
            return { sourceText: 'xin chào', translations: { en: 'hello' } };
          },
        );

      afterEach(() => vi.restoreAllMocks());

      it('times a fresh turn in the order it ran, from the endpoint', async () => {
        const clock = { t: 1_000_000 };
        vi.spyOn(Date, 'now').mockImplementation(() => clock.t);
        const { service, recorded } = makeService({
          transcribeAndTranslate: timedPipeline(clock),
        });
        const socket = new FakeSocket();
        const sessionId = open(service, socket);
        service.pushFrame(socket, frame({ sessionId }));

        await service.end(socket);

        const stages = recorded[0]!.stages!;
        expect(stages.sttDone).toBe(0);
        expect(stages.sttDone!).toBeLessThan(stages.mtDone!);
        expect(stages.mtDone!).toBeLessThan(stages.lineSent!);
        expect(stages.lineSent!).toBeLessThanOrEqual(stages.ttsRequested!);
        expect(recorded[0]).not.toHaveProperty('speculationInFlightAtEnd');
      });

      it('says the turn was no split candidate, and leaves the fusion count out when no fusion ran', async () => {
        const { service, recorded } = makeService();
        const socket = new FakeSocket();
        const sessionId = open(service, socket);
        service.pushFrame(socket, frame({ sessionId }));

        await service.end(socket);

        expect(recorded[0]?.splitCandidate).toBe(false);
        expect(recorded[0]).not.toHaveProperty('fusedCorrections');
      });

      it('counts the fusion corrections the final line carried', async () => {
        const fusion = { heard: 'giao', said: 'dao', at: 2 };
        const homophone = { heard: 'xin', said: 'sin', at: 0 };
        const { service, recorded } = makeService({
          transcribeAndTranslate: vi.fn().mockResolvedValue({
            sourceText: 'xin chào giao',
            translations: { en: 'hello knife' },
            corrections: [homophone, fusion],
            fusedCorrections: [fusion],
          }),
        });
        const socket = new FakeSocket();
        const sessionId = open(service, socket);
        service.pushFrame(socket, frame({ sessionId }));

        await service.end(socket);

        expect(recorded[0]?.fusedCorrections).toBe(1);
      });

      it('counts zero when the fusion ran and nothing of it reached the line', async () => {
        const { service, recorded } = makeService({
          transcribeAndTranslate: vi.fn().mockResolvedValue({
            sourceText: 'xin chào',
            translations: { en: 'hello' },
            fusedCorrections: [],
          }),
        });
        const socket = new FakeSocket();
        const sessionId = open(service, socket);
        service.pushFrame(socket, frame({ sessionId }));

        await service.end(socket);

        expect(recorded[0]?.fusedCorrections).toBe(0);
      });

      it('replays a reused guess’s stages before the endpoint, and the line after it', async () => {
        const clock = { t: 1_000_000 };
        vi.spyOn(Date, 'now').mockImplementation(() => clock.t);
        const { service, recorded } = makeService({
          transcribeAndTranslate: timedPipeline(clock),
        });
        const socket = new FakeSocket();
        const sessionId = open(service, socket);
        service.pushFrame(socket, frame({ sessionId }));

        service.speculate(socket);
        await settleMicrotasks();
        clock.t += 500; // the speaker's hangover: the guess answered before the endpoint
        await service.end(socket);

        expect(recorded[0]?.speculationUsed).toBe(true);
        expect(recorded[0]?.speculationInFlightAtEnd).toBe(false);
        const stages = recorded[0]!.stages!;
        expect(stages.mtDone!).toBeLessThan(0);
        expect(stages.lineSent!).toBeGreaterThanOrEqual(0);
      });
    });

    it('bills nothing to a turn too short to guess at', async () => {
      const { service, recorded } = makeService();
      const socket = new FakeSocket();
      const sessionId = open(service, socket);
      service.pushFrame(socket, frame({ sessionId }));

      await service.end(socket);

      expect(recorded[0]?.liveTranslations).toBe(0);
    });
  });

  describe('rejects what would corrupt the turn', () => {
    it('refuses a frame before session.start', () => {
      const { service } = makeService();
      const socket = new FakeSocket();

      service.pushFrame(socket, frame({ sessionId: 'ghost' }));
      expect(socket.first).toMatchObject({
        type: 'server.error',
        code: 'no_active_session',
      });
    });

    it('refuses a frame carrying another session id', () => {
      const { service } = makeService();
      const socket = new FakeSocket();
      open(service, socket);

      service.pushFrame(socket, frame({ sessionId: 'somebody-else' }));
      expect(socket.ofType('server.error')[0]).toMatchObject({
        code: 'frame_rejected',
      });
    });

    // Gaps are legitimate once the client gates on voice activity; a sequence
    // that fails to advance means a replayed or reordered frame.
    it('refuses a frame whose sequence does not advance', () => {
      const { service } = makeService();
      const socket = new FakeSocket();
      const sessionId = open(service, socket);

      service.pushFrame(socket, frame({ sessionId, sequence: 5 }));
      service.pushFrame(socket, frame({ sessionId, sequence: 5 }));
      expect(socket.ofType('server.error')[0]).toMatchObject({
        code: 'frame_rejected',
      });
    });

    it('accepts a sequence gap left by voice-activity gating', () => {
      const { service } = makeService();
      const socket = new FakeSocket();
      const sessionId = open(service, socket);

      service.pushFrame(socket, frame({ sessionId, sequence: 0 }));
      service.pushFrame(socket, frame({ sessionId, sequence: 40 }));
      expect(socket.ofType('server.error')).toHaveLength(0);
    });

    it('refuses a frame whose sample rate changed mid-turn', () => {
      const { service } = makeService();
      const socket = new FakeSocket();
      const sessionId = open(service, socket);

      service.pushFrame(socket, frame({ sessionId, sequence: 0 }));
      service.pushFrame(
        socket,
        frame({ sessionId, sequence: 1, sampleRate: 48000 }),
      );
      expect(socket.ofType('server.error')[0]?.message).toMatch(/sample rate/);
    });

    it('refuses a turn that carried no audio', async () => {
      const { service, transcribeAndTranslate } = makeService();
      const socket = new FakeSocket();
      open(service, socket);

      await service.end(socket);
      expect(socket.ofType('server.error')[0]).toMatchObject({
        code: 'no_audio',
      });
      expect(transcribeAndTranslate).not.toHaveBeenCalled();
    });

    it('refuses session.end with no turn open', async () => {
      const { service } = makeService();
      const socket = new FakeSocket();

      await service.end(socket);
      expect(socket.first).toMatchObject({ code: 'no_active_session' });
    });
  });

  describe('failure handling', () => {
    it('reports the pipeline message and closes the turn', async () => {
      const { service } = makeService({
        transcribeAndTranslate: vi
          .fn()
          .mockRejectedValue(new BadRequestException('No speech detected')),
      });
      const socket = new FakeSocket();
      const sessionId = open(service, socket);
      service.pushFrame(socket, frame({ sessionId }));

      await service.end(socket);

      expect(socket.ofType('server.error')[0]).toMatchObject({
        code: 'turn_failed',
        message: 'No speech detected',
      });
      expect(socket.ofType('server.session.ended')[0]?.reason).toBe('error');
    });

    /**
     * An empty decode the gate did NOT cause must keep the banner, not quietly
     * start disappearing the moment `NoSpeechDetectedException` exists as a
     * class.
     */
    it('keeps the turn_failed banner for an empty decode the gate did not cause', async () => {
      const { service, recorded } = makeService({
        transcribeAndTranslate: vi
          .fn()
          .mockRejectedValue(new EmptyTranscriptException()),
      });
      const socket = new FakeSocket();
      const sessionId = open(service, socket);
      service.pushFrame(socket, frame({ sessionId }));

      await service.end(socket);

      // Still `turn_failed` for clients older than `detail`; the detail is
      // what lets a current one say "nothing to translate".
      expect(socket.ofType('server.error')[0]).toMatchObject({
        code: 'turn_failed',
        detail: 'no_speech',
      });
      expect(socket.ofType('server.transcript.final')).toHaveLength(0);
      expect(socket.ofType('server.turn.embedding')).toHaveLength(0);
      expect(socket.ofType('server.session.ended')[0]?.reason).toBe('error');
      expect(recorded[0]).toMatchObject({ completed: false, reason: 'error' });
    });

    it('sends no detail for a turn that failed for any other reason', async () => {
      const { service } = makeService({
        transcribeAndTranslate: vi
          .fn()
          .mockRejectedValue(new BadRequestException('Something else')),
      });
      const socket = new FakeSocket();
      const sessionId = open(service, socket);
      service.pushFrame(socket, frame({ sessionId }));

      await service.end(socket);

      const error = socket.ofType('server.error')[0];
      expect(error).toMatchObject({ code: 'turn_failed' });
      expect(error).not.toHaveProperty('detail');
    });

    /**
     * A turn the sidecar refused for having too little speech ends quietly:
     * no error banner, no final, no vector — just a `no_speech` close reason
     * and a metrics row, so the rate stays countable without alarming anybody.
     */
    it('ends a gated turn quietly as no_speech, with no banner', async () => {
      const { service, recorded } = makeService({
        transcribeAndTranslate: vi
          .fn()
          .mockRejectedValue(new NoSpeechDetectedException()),
      });
      const socket = new FakeSocket();
      const sessionId = open(service, socket);
      service.pushFrame(socket, frame({ sessionId }));

      await service.end(socket);

      expect(socket.ofType('server.error')).toHaveLength(0);
      expect(socket.ofType('server.transcript.final')).toHaveLength(0);
      expect(socket.ofType('server.turn.embedding')).toHaveLength(0);
      expect(socket.ofType('server.session.ended')[0]?.reason).toBe(
        'no_speech',
      );
      expect(recorded[0]).toMatchObject({
        completed: false,
        reason: 'no_speech',
      });
    });

    it('asks the sidecar for the speech floor on the final recognition', async () => {
      const { service, transcribeAndTranslate } = makeService();
      const socket = new FakeSocket();
      const sessionId = open(service, socket);
      service.pushFrame(socket, frame({ sessionId }));

      await service.end(socket);

      expect(transcribeAndTranslate).toHaveBeenCalledWith(
        expect.objectContaining({ minSpeechMs: STT_MIN_SPEECH_MS }),
        expect.anything(),
      );
    });

    // An audio/mpeg payload cannot be framed as raw samples — saying so beats sending frames the client decodes as noise.
    it('reports a TTS backend whose output is not PCM WAV', async () => {
      const { service, synthesize, recorded } = makeService({
        transcribeAndTranslate: vi.fn().mockResolvedValue({
          sourceText: 'xin chào',
          translations: { en: 'Hello, how are you?' },
        }),
        synthesize: vi.fn().mockResolvedValue({
          bytes: new Uint8Array(Buffer.from('ID3 mp3 payload')),
          mimeType: 'audio/mpeg',
        }),
      });
      const socket = new FakeSocket();
      const sessionId = open(service, socket);
      service.pushFrame(socket, frame({ sessionId }));

      await service.end(socket);

      expect(socket.ofType('server.audio.frame')).toHaveLength(0);
      expect(socket.ofType('server.error')[0]).toMatchObject({
        code: 'unsupported_audio',
      });
      // Stops at the first unusable clause rather than reporting once per clause.
      expect(synthesize).toHaveBeenCalledTimes(1);
      // The transcript still went out — only the audio could not be framed.
      expect(socket.ofType('server.transcript.final')).toHaveLength(1);

      // A turn the listener never heard is not a completed turn, in either
      // place that says so. Calling it 'completed' put a turn that delivered no
      // audio into the latency table beside turns that delivered all of it, and
      // told the client the same story right after an error saying otherwise.
      expect(socket.ofType('server.session.ended')[0]?.reason).toBe(
        'unsupported_audio',
      );
      expect(recorded).toHaveLength(1);
      expect(recorded[0]?.completed).toBe(false);
    });

    // The same latency table, spoiled from the other side: `end()` refuses to
    // record a turn whose client left before synthesis, but a client leaving
    // *during* it used to be filed as a success — with a lastAudioAtMs cut short
    // by the departure, which reads as an unusually fast turn.
    // This used to assert that nothing was recorded. The quota was spent either
    // way, so silence made requests-per-minute computed from the log read lower
    // than reality — and continuous capture produces more abandoned turns than any
    // other mode. The row is written and marked incomplete, so a latency table
    // that filters on `completed` is unaffected while the cost is still accounted
    // for.
    it('records an abandoned turn as incomplete rather than not at all', async () => {
      const { service, recorded } = makeService({
        transcribeAndTranslate: vi.fn().mockResolvedValue({
          sourceText: 'xin chào',
          translations: { en: 'Hello, how are you?' },
        }),
        synthesize: vi.fn(() => {
          // Gone while the first of the two clauses is being synthesized.
          service.disconnect(socket);
          return Promise.resolve({ bytes: ttsWav(200), mimeType: 'audio/wav' });
        }),
      });
      const socket = new FakeSocket();
      const sessionId = open(service, socket);
      service.pushFrame(socket, frame({ sessionId }));

      await service.end(socket);

      expect(recorded).toHaveLength(1);
      expect(recorded[0]).toMatchObject({
        completed: false,
        reason: 'abandoned',
      });
    });
  });

  // This replaces a test that asserted the opposite — that a start during a
  // translation was refused with `session_busy`. That guard existed because a
  // one-entry map meant the second turn overwrote the first, and the in-flight
  // `end()` then finished by deleting a turn the client had just been handed.
  // Keyed by session id, the collision cannot happen, and letting the speaker
  // carry on talking through a translation is the entire point of the change.
  it('opens a turn while another is still being translated', async () => {
    let release: (() => void) | undefined;
    const { service } = makeService({
      transcribeAndTranslate: vi.fn(
        () =>
          new Promise((resolve) => {
            release = () =>
              resolve({
                sourceText: 'xin chào',
                translations: { en: 'hello' },
              });
          }),
      ),
    });
    const socket = new FakeSocket();
    const first = open(service, socket, 'turn-1');
    service.pushFrame(socket, frame({ sessionId: first }));

    const turn = service.end(socket, first);
    const second = open(service, socket, 'turn-2'); // the speaker keeps going

    expect(socket.ofType('server.error')).toHaveLength(0);
    expect(second).not.toBe(first);
    const readies = socket.ofType('server.session.ready');
    expect(readies).toHaveLength(2);
    expect(readies.map((e) => e.turnId)).toEqual(['turn-1', 'turn-2']);

    // The second turn takes audio while the first is still translating, and the
    // first still finishes normally.
    service.pushFrame(socket, frame({ sessionId: second }));
    expect(socket.ofType('server.error')).toHaveLength(0);

    release?.();
    await turn;
    const ended = socket.ofType('server.session.ended');
    expect(ended).toHaveLength(1);
    expect(ended[0]?.reason).toBe('completed');
    // Only the turn that ended was closed; the other is still open.
    expect(ended[0]?.sessionId).toBe(first);
  });

  describe('concurrency ceilings', () => {
    // Fairness, not resources: one client must not be able to take the machine.
    it('refuses a fourth turn on one socket, naming the refused turn', () => {
      const { service } = makeService();
      const socket = new FakeSocket();
      open(service, socket, 'turn-1');
      open(service, socket, 'turn-2');
      open(service, socket, 'turn-3');

      service.start(
        socket,
        { languagePair: { source: 'vi', target: 'en' }, voiceGender: 'female' },
        'turn-4',
      );

      expect(socket.ofType('server.session.ready')).toHaveLength(3);
      const error = socket.ofType('server.error')[0];
      expect(error).toMatchObject({ code: 'too_many_turns' });
      // The refusal happens before any session id exists, so the client's own
      // name is the only thing that can identify which turn was turned away. A
      // client that cannot tell leaves an ordered playback queue waiting forever.
      expect(error?.turnId).toBe('turn-4');
      expect(error?.sessionId).toBeUndefined();
    });

    // The ceiling that actually guards the machine. The sidecars are one shared
    // process each, so a per-socket limit cannot see two sockets at three turns
    // apiece — six concurrent inferences with neither socket's ceiling touched.
    it('refuses a seventh turn across sockets even though no socket is full', () => {
      const { service } = makeService();
      const one = new FakeSocket();
      const two = new FakeSocket();
      const three = new FakeSocket();
      for (const socket of [one, two]) {
        open(service, socket, 'a');
        open(service, socket, 'b');
        open(service, socket, 'c');
      }

      service.start(
        three,
        { languagePair: { source: 'vi', target: 'en' }, voiceGender: 'female' },
        'turn-7',
      );

      expect(three.ofType('server.session.ready')).toHaveLength(0);
      expect(three.ofType('server.error')[0]).toMatchObject({
        code: 'too_many_turns',
        turnId: 'turn-7',
      });
      // The socket that was refused had no turns at all, so a per-socket ceiling
      // would have allowed this one.
      expect(one.ofType('server.error')).toHaveLength(0);
      expect(two.ofType('server.error')).toHaveLength(0);
    });

    it('frees the ceiling again once a turn closes', async () => {
      const { service } = makeService();
      const socket = new FakeSocket();
      const first = open(service, socket, 'turn-1');
      open(service, socket, 'turn-2');
      open(service, socket, 'turn-3');

      service.pushFrame(socket, frame({ sessionId: first }));
      await service.end(socket, first);

      open(service, socket, 'turn-4');
      expect(socket.ofType('server.error')).toHaveLength(0);
    });
  });

  describe('language support', () => {
    it('refuses a turn before any session id exists, with a readable reason', () => {
      const { service } = makeService({
        languageRefusal: 'This server cannot speak en right now',
      });
      const socket = new FakeSocket();

      service.start(
        socket,
        { languagePair: { source: 'vi', target: 'en' }, voiceGender: 'female' },
        'turn-1',
      );

      expect(socket.ofType('server.session.ready')).toHaveLength(0);
      const error = socket.ofType('server.error')[0];
      expect(error).toMatchObject({
        code: 'language_unavailable',
        message: 'This server cannot speak en right now',
        turnId: 'turn-1',
      });
      expect(error?.sessionId).toBeUndefined();
    });

    it('starts the turn normally once no language is refused', () => {
      const { service } = makeService({ languageRefusal: null });
      const socket = new FakeSocket();

      service.start(
        socket,
        { languagePair: { source: 'vi', target: 'en' }, voiceGender: 'female' },
        'turn-1',
      );

      expect(socket.ofType('server.error')).toHaveLength(0);
      expect(socket.ofType('server.session.ready')).toHaveLength(1);
    });
  });

  describe('language mode', () => {
    const start = (
      service: TranslationSessionService,
      socket: FakeSocket,
      languagePair: { source: LanguageCode | 'detect'; target: LanguageCode },
      twoWay?: boolean,
    ) =>
      service.start(
        socket,
        {
          languagePair,
          voiceGender: 'female',
          ...(twoWay === undefined ? {} : { twoWay }),
        },
        'turn-1',
      );

    it('runs a declared pair with no twoWay exactly as before, echoing declared', () => {
      const { service } = makeService();
      const socket = new FakeSocket();

      start(service, socket, { source: 'vi', target: 'en' });

      expect(socket.ofType('server.error')).toHaveLength(0);
      const ready = socket.ofType('server.session.ready')[0];
      expect(ready).toMatchObject({ turnId: 'turn-1', mode: 'declared' });
      expect(ready).not.toHaveProperty('modeReason');
    });

    it('runs twoWay as the declared pair and says why, when identification is unknown', () => {
      const { service } = makeService({ identifiable: null });
      const socket = new FakeSocket();

      start(service, socket, { source: 'vi', target: 'en' }, true);

      expect(socket.ofType('server.error')).toHaveLength(0);
      expect(socket.ofType('server.session.ready')[0]).toMatchObject({
        mode: 'declared',
        modeReason: 'language_detection',
      });
    });

    /**
     * A pipeline whose recognition heard `heard`, for a two-way turn: it asks
     * the resolver the turn was given, exactly as the real pipeline does, and
     * answers in the plan that came back. A declared turn gets the old answer.
     */
    const resolving = (...heards: HeardLanguage[]) => {
      const resolved: ResolvedTurnInput[] = [];
      let call = 0;
      const fn = vi.fn(
        async (
          _input: TranslateTurnInput,
          languages: TurnLanguagePlan | TurnLanguageResolver,
        ) => {
          if (!('resolve' in languages)) {
            return { sourceText: 'xin chào', translations: { en: 'hello' } };
          }
          const heard = heards[Math.min(call, heards.length - 1)]!;
          call += 1;
          const turn = languages.resolve(heard);
          resolved.push(turn);
          return {
            sourceText: `said in ${turn.plan.recognition}`,
            translations: Object.fromEntries(
              turn.plan.targets.map((target) => [target, `in ${target}`]),
            ),
            language: turn.plan.recognition,
            heard,
          };
        },
      );
      return { transcribeAndTranslate: fn, resolved };
    };

    const twoWayTurn = async (
      service: TranslationSessionService,
      socket: FakeSocket,
      options: Partial<SessionOptions> = {},
      {
        speculate = false,
        userId,
      }: { speculate?: boolean; userId?: string } = {},
    ) => {
      service.start(
        socket,
        {
          languagePair: { source: 'vi', target: 'en' },
          voiceGender: 'female',
          twoWay: true,
          ...options,
        },
        undefined,
        userId,
      );
      const sessionId = socket.ofType('server.session.ready').at(-1)!.sessionId;
      service.pushFrame(socket, frame({ sessionId }));
      if (speculate) service.speculate(socket, sessionId);
      await service.end(socket, sessionId);
      return sessionId;
    };

    const finalOf = (socket: FakeSocket, sessionId: string) =>
      socket
        .ofType('server.transcript.final')
        .find((event) => event.sessionId === sessionId)!.segment;

    it('runs a two-way start as two-way when the engine can identify both sides', () => {
      const { service } = makeService({ identifiable: ['vi', 'en'] });
      const socket = new FakeSocket();

      start(service, socket, { source: 'en', target: 'vi' }, true);

      const ready = socket.ofType('server.session.ready')[0];
      expect(ready).toMatchObject({ mode: 'two-way' });
      expect(ready).not.toHaveProperty('modeReason');
    });

    it('re-decides the final on the whole turn, in the language it heard', async () => {
      const { transcribeAndTranslate } = resolving({
        language: 'en',
        confidence: 0.97,
      });
      const { service } = makeService({
        identifiable: ['vi', 'en'],
        transcribeAndTranslate,
      });
      const socket = new FakeSocket();

      const sessionId = await twoWayTurn(service, socket);

      const segment = finalOf(socket, sessionId);
      expect(segment.sourceLanguages).toEqual(['en']);
      expect(segment.translations).toEqual({ vi: 'in vi' });
      expect(segment.sourceText).toBe('said in en');
    });

    it('biases an uncertain single-speaker turn toward the source', async () => {
      const { transcribeAndTranslate } = resolving({
        language: 'en',
        confidence: 0.52,
      });
      const { service } = makeService({
        identifiable: ['vi', 'en'],
        transcribeAndTranslate,
      });
      const socket = new FakeSocket();

      const sessionId = await twoWayTurn(service, socket);

      expect(finalOf(socket, sessionId).sourceLanguages).toEqual(['vi']);
    });

    it('falls back to the declared decode when the sidecar ignores candidates', async () => {
      const { transcribeAndTranslate } = resolving({
        language: 'vi',
        confidence: null,
      });
      const { service } = makeService({
        identifiable: ['vi', 'en'],
        transcribeAndTranslate,
      });
      const socket = new FakeSocket();

      const sessionId = await twoWayTurn(service, socket);

      expect(socket.ofType('server.session.ready')[0]).toMatchObject({
        mode: 'two-way',
      });
      expect(finalOf(socket, sessionId).sourceLanguages).toEqual(['vi']);
    });

    it("takes the previous turn's language from the turn opened before it", async () => {
      const { transcribeAndTranslate } = resolving(
        { language: 'en', confidence: 0.98 },
        { language: 'vi', confidence: 0.51 },
      );
      const { service } = makeService({
        identifiable: ['vi', 'en'],
        transcribeAndTranslate,
      });
      const socket = new FakeSocket();

      await twoWayTurn(service, socket);
      const second = await twoWayTurn(service, socket);

      expect(finalOf(socket, second).sourceLanguages).toEqual(['en']);
    });

    it('carries context only from turns in the same language', async () => {
      const { transcribeAndTranslate, resolved } = resolving(
        { language: 'en', confidence: 0.98 },
        { language: 'vi', confidence: 0.98 },
        { language: 'en', confidence: 0.98 },
      );
      const { service } = makeService({
        identifiable: ['vi', 'en'],
        transcribeAndTranslate,
      });
      const socket = new FakeSocket();

      await twoWayTurn(service, socket);
      await twoWayTurn(service, socket);
      await twoWayTurn(service, socket);

      expect(resolved.map((turn) => turn.context)).toEqual([
        [],
        [],
        ['said in en'],
      ]);
    });

    it('restores a turn decided in Vietnamese whose provisional language was English', async () => {
      const { transcribeAndTranslate, resolved } = resolving({
        language: 'vi',
        confidence: 0.97,
      });
      const { service } = makeService({
        identifiable: ['vi', 'en'],
        transcribeAndTranslate,
      });
      const socket = new FakeSocket();

      await twoWayTurn(service, socket, {
        languagePair: { source: 'en', target: 'vi' },
        repairDisplay: true,
      });

      // English needs no restore, so the provisional plan would have asked for
      // none; the decided one is Vietnamese, and does.
      expect(resolved[0]!.restoreDisplay).toBeDefined();
      expect(resolved[0]!.plan.recognition).toBe('vi');
    });

    it("a discarded speculation does not decide the turn's language", async () => {
      // The guess heard English; more audio followed, so the final reads the
      // turn again and hears Vietnamese.
      const { transcribeAndTranslate } = resolving(
        { language: 'en', confidence: 0.95 },
        { language: 'vi', confidence: 0.97 },
      );
      const { service } = makeService({
        identifiable: ['vi', 'en'],
        transcribeAndTranslate,
      });
      const socket = new FakeSocket();
      service.start(socket, {
        languagePair: { source: 'vi', target: 'en' },
        voiceGender: 'female',
        twoWay: true,
      });
      const sessionId = socket.ofType('server.session.ready').at(-1)!.sessionId;
      service.pushFrame(socket, frame({ sessionId }));
      service.speculate(socket, sessionId);
      service.pushFrame(
        socket,
        frame({ sessionId, sequence: 1, timestamp: 320 }),
      );
      await service.end(socket, sessionId);

      expect(transcribeAndTranslate).toHaveBeenCalledTimes(2);
      expect(finalOf(socket, sessionId).sourceLanguages).toEqual(['vi']);
    });

    it('reuses a speculation when the final decides the language it was translated in', async () => {
      const { transcribeAndTranslate } = resolving({
        language: 'en',
        confidence: 0.95,
      });
      const { service, recorded } = makeService({
        identifiable: ['vi', 'en'],
        transcribeAndTranslate,
      });
      const socket = new FakeSocket();

      const sessionId = await twoWayTurn(
        service,
        socket,
        {},
        { speculate: true },
      );

      expect(transcribeAndTranslate).toHaveBeenCalledTimes(1);
      expect(finalOf(socket, sessionId).sourceLanguages).toEqual(['en']);
      expect(recorded[0]?.speculationUsed).toBe(true);
    });

    it('runs a second identifying socket of the same user as one-way', () => {
      const { service } = makeService({ identifiable: ['vi', 'en'] });
      const first = new FakeSocket();
      const second = new FakeSocket();
      const options = {
        languagePair: { source: 'vi', target: 'en' } as const,
        voiceGender: 'female' as const,
        twoWay: true,
      };

      service.start(first, options, 't1', 'alice');
      service.start(second, options, 't2', 'alice');
      // The same socket keeps its slot turn after turn.
      service.start(first, options, 't3', 'alice');

      expect(first.ofType('server.session.ready').map((r) => r.mode)).toEqual([
        'two-way',
        'two-way',
      ]);
      expect(second.ofType('server.session.ready')[0]).toMatchObject({
        mode: 'declared',
        modeReason: 'lid_capacity',
      });
      // Closing the first gives the slot to whoever asks next.
      service.disconnect(first);
      service.start(second, options, 't4', 'alice');
      expect(second.ofType('server.session.ready').at(-1)).toMatchObject({
        mode: 'two-way',
      });
    });

    it('speaks a reversed turn with the voice chosen for its language', async () => {
      const { transcribeAndTranslate } = resolving({
        language: 'en',
        confidence: 0.97,
      });
      const { service, synthesize } = makeService({
        identifiable: ['vi', 'en'],
        transcribeAndTranslate,
      });
      const socket = new FakeSocket();

      await twoWayTurn(service, socket, {
        voice: 'declared-voice',
        voices: { vi: 'voice-vi', en: 'voice-en' },
      });

      // Heard in English, so it is spoken in Vietnamese, with that voice.
      expect(synthesize).toHaveBeenCalledWith(
        expect.objectContaining({ language: 'vi', voice: 'voice-vi' }),
      );
    });

    describe('voice per language', () => {
      const muteVi = {
        voiceByLanguage: { vi: { speak: false }, en: { speed: 1.5 } },
      } as const;

      it('a reply into a muted language is shown and never synthesized, and settles at the caption rate', async () => {
        const reprice = vi.spyOn(TranslationMeter.prototype, 'repriceTurn');
        try {
          const { transcribeAndTranslate } = resolving({
            language: 'en',
            confidence: 0.97,
          });
          const { service, synthesize, synthesizeStream } = makeService({
            identifiable: ['vi', 'en'],
            transcribeAndTranslate,
          });
          const socket = new FakeSocket();

          const sessionId = await twoWayTurn(service, socket, muteVi);

          expect(synthesize).not.toHaveBeenCalled();
          expect(synthesizeStream).not.toHaveBeenCalled();
          expect(socket.ofType('server.audio.frame')).toHaveLength(0);
          expect(finalOf(socket, sessionId).translations).toMatchObject({
            vi: 'in vi',
          });
          expect(reprice).toHaveBeenCalledWith(sessionId, 1);
        } finally {
          reprice.mockRestore();
        }
      });

      it('a reply into the language left on is spoken at its own rate, tagged, and not repriced', async () => {
        const reprice = vi.spyOn(TranslationMeter.prototype, 'repriceTurn');
        try {
          const { transcribeAndTranslate } = resolving({
            language: 'vi',
            confidence: 0.97,
          });
          const { service, synthesize } = makeService({
            identifiable: ['vi', 'en'],
            transcribeAndTranslate,
          });
          const socket = new FakeSocket();

          await twoWayTurn(service, socket, { ...muteVi, speed: 0.75 });

          expect(synthesize).toHaveBeenCalledWith(
            expect.objectContaining({ language: 'en', speed: 1.5 }),
          );
          const frames = socket.ofType('server.audio.frame');
          expect(frames.length).toBeGreaterThan(0);
          expect(frames.every((f) => f.lang === 'en')).toBe(true);
          expect(reprice).not.toHaveBeenCalled();
        } finally {
          reprice.mockRestore();
        }
      });

      it('a field a language leaves out falls back to the flat one', async () => {
        const { transcribeAndTranslate } = resolving({
          language: 'en',
          confidence: 0.97,
        });
        const { service, synthesize } = makeService({
          identifiable: ['vi', 'en'],
          transcribeAndTranslate,
        });
        const socket = new FakeSocket();

        await twoWayTurn(service, socket, {
          speed: 0.75,
          voiceGender: 'male',
          voiceByLanguage: { vi: { voice: 'voice-vi' } },
        });

        expect(synthesize).toHaveBeenCalledWith(
          expect.objectContaining({
            language: 'vi',
            voice: 'voice-vi',
            speed: 0.75,
            voiceGender: 'male',
          }),
        );
      });

      it('never hands the target’s flat voice to a reply spoken in the source', async () => {
        const { transcribeAndTranslate } = resolving({
          language: 'en',
          confidence: 0.97,
        });
        const { service, synthesize } = makeService({
          identifiable: ['vi', 'en'],
          transcribeAndTranslate,
        });
        const socket = new FakeSocket();

        // An English voice chosen, no Vietnamese one: heard in English, the
        // turn is spoken in Vietnamese, by an engine the English token means
        // nothing to.
        await twoWayTurn(service, socket, { voice: 'en-speaker-3' });

        expect(synthesize).toHaveBeenCalledWith(
          expect.objectContaining({ language: 'vi', voice: undefined }),
        );
      });

      it('a muted language the engine cannot speak right now refuses nothing', () => {
        const { service } = makeService({
          identifiable: ['vi', 'en'],
          refusalFor: (plan) =>
            plan.voiceOutput && plan.spoken === 'vi'
              ? 'This server cannot speak vi right now'
              : null,
        });
        const socket = new FakeSocket();

        service.start(
          socket,
          {
            languagePair: { source: 'vi', target: 'en' },
            voiceGender: 'female',
            twoWay: true,
            ...muteVi,
          },
          't1',
        );
        expect(socket.ofType('server.error')).toHaveLength(0);
        expect(socket.ofType('server.session.ready')).toHaveLength(1);

        // Unmuted, the same engine state refuses it, as it always has.
        const other = new FakeSocket();
        service.start(
          other,
          {
            languagePair: { source: 'vi', target: 'en' },
            voiceGender: 'female',
            twoWay: true,
          },
          't2',
        );
        expect(other.ofType('server.error')[0]?.code).toBe(
          'language_unavailable',
        );
      });
    });

    it('decodes a degraded two-way turn in its declared source', async () => {
      const { service, transcribeAndTranslate } = makeService();
      const socket = new FakeSocket();
      start(service, socket, { source: 'vi', target: 'en' }, true);
      const sessionId = socket.ofType('server.session.ready')[0]!.sessionId;

      service.pushFrame(socket, frame({ sessionId }));
      await service.end(socket, sessionId);

      expect(transcribeAndTranslate).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          recognition: 'vi',
          sourceLanguages: ['vi'],
          targets: ['en'],
        }),
      );
    });

    it('refuses an undeclared source before any session id exists, with a detail', () => {
      const { service } = makeService({ identifiable: ['vi'] });
      const socket = new FakeSocket();

      start(service, socket, { source: 'detect', target: 'en' });

      expect(socket.ofType('server.session.ready')).toHaveLength(0);
      const error = socket.ofType('server.error')[0];
      expect(error).toMatchObject({
        code: 'language_unavailable',
        detail: 'language_detection',
        turnId: 'turn-1',
      });
      expect(error?.sessionId).toBeUndefined();
    });

    /** A detect turn targeting `target`, on a socket owned by `userId`. */
    const detectTurn = async (
      service: TranslationSessionService,
      socket: FakeSocket,
      target: LanguageCode = 'en',
      userId?: string,
    ) =>
      twoWayTurn(
        service,
        socket,
        { languagePair: { source: 'detect', target }, twoWay: undefined },
        { userId },
      );

    it('runs an undeclared source as detect when the engine can identify every candidate', () => {
      const { service } = makeService({ identifiable: ['vi', 'en'] });
      const socket = new FakeSocket();

      start(service, socket, { source: 'detect', target: 'en' });

      expect(socket.ofType('server.error')).toHaveLength(0);
      const ready = socket.ofType('server.session.ready')[0];
      expect(ready).toMatchObject({ mode: 'detect' });
      expect(ready).not.toHaveProperty('modeReason');
    });

    it('asks the recognizer to choose among the identifiable languages', async () => {
      const { transcribeAndTranslate } = resolving({
        language: 'vi',
        confidence: 0.97,
      });
      const { service } = makeService({
        identifiable: ['vi', 'en'],
        transcribeAndTranslate,
      });
      const socket = new FakeSocket();

      await detectTurn(service, socket, 'zh');

      const [, languages] = transcribeAndTranslate.mock.calls[0]!;
      expect(languages).toMatchObject({
        provisional: 'vi',
        candidates: ['vi', 'en'],
      });
    });

    it('translates a detect turn heard in another language into the target and speaks it', async () => {
      const { transcribeAndTranslate } = resolving({
        language: 'vi',
        confidence: 0.97,
      });
      const { service, synthesize, recorded } = makeService({
        identifiable: ['vi', 'en'],
        transcribeAndTranslate,
      });
      const socket = new FakeSocket();

      const sessionId = await detectTurn(service, socket);

      const segment = finalOf(socket, sessionId);
      expect(segment.sourceLanguages).toEqual(['vi']);
      expect(segment.translations).toEqual({ en: 'in en' });
      // Same role the save derives from the stored `['en', 'vi', 'zh']`:
      // Vietnamese is registry-first, so `speaker_a` in every conversation.
      expect(segment.speakerRole).toBe('speaker_a');
      expect(synthesize).toHaveBeenCalledWith(
        expect.objectContaining({ language: 'en' }),
      );
      expect(recorded[0]).toMatchObject({
        completed: true,
        languagePair: { source: 'detect', target: 'en' },
      });
      expect(socket.ofType('server.session.ended')[0]?.reason).toBe(
        'completed',
      );
    });

    it('shows a detect turn heard in its target as transcript only, closing it like a text-only turn', async () => {
      const { transcribeAndTranslate } = resolving({
        language: 'en',
        confidence: 0.97,
      });
      const { service, synthesize, synthesizeStream, recorded } = makeService({
        identifiable: ['vi', 'en'],
        transcribeAndTranslate,
      });
      const socket = new FakeSocket();

      const sessionId = await detectTurn(service, socket);

      const segment = finalOf(socket, sessionId);
      expect(segment.sourceLanguages).toEqual(['en']);
      expect(segment.translations).toEqual({});
      expect(segment.sourceText).toBe('said in en');
      expect(segment.speakerRole).toBe('speaker_b');
      expect(synthesize).not.toHaveBeenCalled();
      expect(synthesizeStream).not.toHaveBeenCalled();
      expect(socket.ofType('server.audio.frame')).toHaveLength(0);
      expect(socket.ofType('server.error')).toHaveLength(0);
      expect(recorded[0]).toMatchObject({
        completed: true,
        reason: 'voice_off',
      });
      expect(socket.ofType('server.session.ended')[0]?.reason).toBe(
        'voice_off',
      );
    });

    it('keeps a transcript-only turn out of the context later turns are translated against', async () => {
      const { transcribeAndTranslate, resolved } = resolving(
        { language: 'vi', confidence: 0.98 },
        { language: 'en', confidence: 0.98 },
        { language: 'vi', confidence: 0.98 },
      );
      const { service } = makeService({
        identifiable: ['vi', 'en'],
        transcribeAndTranslate,
      });
      const socket = new FakeSocket();

      await detectTurn(service, socket);
      await detectTurn(service, socket);
      await detectTurn(service, socket);

      expect(resolved.map((turn) => turn.context)).toEqual([
        [],
        [],
        ['said in vi'],
      ]);
    });

    it("falls an unsure detect final back on the previous turn's language, with no source to lean on", async () => {
      const { transcribeAndTranslate } = resolving(
        { language: 'vi', confidence: 0.98 },
        { language: 'en', confidence: 0.51 },
      );
      const { service } = makeService({
        identifiable: ['vi', 'en'],
        transcribeAndTranslate,
      });
      const socket = new FakeSocket();

      await detectTurn(service, socket);
      const second = await detectTurn(service, socket);

      expect(finalOf(socket, second).sourceLanguages).toEqual(['vi']);
    });

    it('keeps what an unsure first detect turn heard, having nothing to fall back on', async () => {
      const { transcribeAndTranslate } = resolving({
        language: 'en',
        confidence: 0.51,
      });
      const { service } = makeService({
        identifiable: ['vi', 'en'],
        transcribeAndTranslate,
      });
      const socket = new FakeSocket();

      const sessionId = await detectTurn(service, socket, 'vi');

      expect(finalOf(socket, sessionId).sourceLanguages).toEqual(['en']);
    });

    it('refuses a detect start over the identification cap, where two-way would run one-way', () => {
      const { service } = makeService({ identifiable: ['vi', 'en'] });
      const first = new FakeSocket();
      const second = new FakeSocket();
      const options = {
        languagePair: { source: 'detect', target: 'en' } as const,
        voiceGender: 'female' as const,
      };

      service.start(first, options, 't1', 'alice');
      service.start(second, options, 't2', 'alice');

      expect(first.ofType('server.session.ready')[0]).toMatchObject({
        mode: 'detect',
      });
      expect(second.ofType('server.session.ready')).toHaveLength(0);
      expect(second.ofType('server.error')[0]).toMatchObject({
        code: 'language_unavailable',
        detail: 'lid_capacity',
        turnId: 't2',
      });
    });

    it('refuses an undeclared source asked to run two-way the same way', () => {
      const { service } = makeService({ identifiable: null });
      const socket = new FakeSocket();

      start(service, socket, { source: 'detect', target: 'vi' }, true);

      expect(socket.ofType('server.session.ready')).toHaveLength(0);
      expect(socket.ofType('server.error')[0]).toMatchObject({
        code: 'language_unavailable',
        detail: 'language_detection',
      });
    });
  });

  describe('turns do not interfere', () => {
    it('keeps each turn’s audio in its own buffer', async () => {
      const { service, transcribeAndTranslate } = makeService();
      const socket = new FakeSocket();
      const a = open(service, socket, 'turn-a');
      const b = open(service, socket, 'turn-b');

      // Two frames into A, one into B.
      service.pushFrame(socket, frame({ sessionId: a, sequence: 0 }));
      service.pushFrame(socket, frame({ sessionId: a, sequence: 1 }));
      service.pushFrame(socket, frame({ sessionId: b, sequence: 0 }));

      await service.end(socket, b);
      const bWav = transcribeAndTranslate.mock.calls.at(-1)?.[0] as
        TranslateTurnInput | undefined;
      await service.end(socket, a);
      const aWav = transcribeAndTranslate.mock.calls.at(-1)?.[0] as
        TranslateTurnInput | undefined;

      // A carries twice the audio B does. Had the buffers mixed, they would
      // match — which is the failure this asserts against, since a mixed buffer
      // corrupts the utterance without reporting anything.
      expect(aWav?.audio.byteLength).toBeGreaterThan(
        bWav?.audio.byteLength ?? 0,
      );
    });

    it('lets one turn fail without disturbing another', async () => {
      const { service } = makeService({
        transcribeAndTranslate: vi
          .fn()
          .mockRejectedValueOnce(new BadRequestException('No speech detected'))
          .mockResolvedValue({
            sourceText: 'xin chào',
            translations: { en: 'hello' },
          }),
      });
      const socket = new FakeSocket();
      const a = open(service, socket, 'turn-a');
      const b = open(service, socket, 'turn-b');
      service.pushFrame(socket, frame({ sessionId: a }));
      service.pushFrame(socket, frame({ sessionId: b }));

      await service.end(socket, a);
      await service.end(socket, b);

      const ended = socket.ofType('server.session.ended');
      expect(ended.find((e) => e.sessionId === a)?.reason).toBe('error');
      expect(ended.find((e) => e.sessionId === b)?.reason).toBe('completed');
    });

    it('closes every turn when the socket drops', () => {
      const { service } = makeService();
      const socket = new FakeSocket();
      const a = open(service, socket, 'turn-a');
      open(service, socket, 'turn-b');
      open(service, socket, 'turn-c');

      service.disconnect(socket);

      // Nothing is reachable afterwards: a frame for a turn the socket used to
      // hold finds no turn at all.
      service.pushFrame(socket, frame({ sessionId: a }));
      expect(socket.ofType('server.error')[0]).toMatchObject({
        code: 'no_active_session',
      });
    });
  });

  describe('client-reported metrics', () => {
    // Two headline numbers — capture coverage and how far the translation drifts
    // behind the speaker — exist only on the client: this server cannot know when
    // someone began speaking or when a loudspeaker produced sound.
    it('files a row for a turn the socket still holds', () => {
      const { service, recordedClient } = makeService();
      const socket = new FakeSocket();
      const sessionId = open(service, socket);

      service.recordClientMetrics(socket, clientMetrics(sessionId));

      expect(recordedClient).toHaveLength(1);
      expect(recordedClient[0]).toMatchObject({ sessionId, outcome: 'played' });
    });

    // Measurements for a turn necessarily arrive after it ends: they say when its
    // audio finished playing. Refusing them would drop every row worth having.
    it('files a row for a turn that just closed', async () => {
      const { service, recordedClient } = makeService();
      const socket = new FakeSocket();
      const sessionId = open(service, socket);
      service.pushFrame(socket, frame({ sessionId }));
      await service.end(socket, sessionId);

      service.recordClientMetrics(socket, clientMetrics(sessionId));

      expect(recordedClient).toHaveLength(1);
    });

    // The whole security of this path. A turn id is not a capability, and
    // /ws/translate takes no authentication, so without the ownership check any
    // client could file rows against another client's turn by naming it.
    it('refuses a row for a turn belonging to a different socket', () => {
      const { service, recordedClient } = makeService();
      const mine = new FakeSocket();
      const theirs = new FakeSocket();
      const sessionId = open(service, mine);
      open(service, theirs);

      service.recordClientMetrics(theirs, clientMetrics(sessionId));

      expect(recordedClient).toHaveLength(0);
    });

    it('refuses a row for a turn that never existed', () => {
      const { service, recordedClient } = makeService();
      const socket = new FakeSocket();
      open(service, socket);

      service.recordClientMetrics(socket, clientMetrics('invented'));

      expect(recordedClient).toHaveLength(0);
    });

    // Silently. Telling a caller which ids exist would make this an oracle for
    // guessing them.
    it('says nothing to the client about a refused row', () => {
      const { service } = makeService();
      const socket = new FakeSocket();
      open(service, socket);
      const before = socket.events.length;

      service.recordClientMetrics(socket, clientMetrics('invented'));

      expect(socket.events).toHaveLength(before);
    });

    // A client sends one row per turn, so a second is either a bug or an attempt to
    // make this endpoint write to disk in a loop. Each accepted row costs a log line
    // and a queued append, which is enough for one connection to drive log and disk
    // growth at line rate on an endpoint that takes no authentication.
    it('accepts one row per turn and ignores repeats', () => {
      const { service, recordedClient } = makeService();
      const socket = new FakeSocket();
      const sessionId = open(service, socket);

      for (let i = 0; i < 50; i += 1) {
        service.recordClientMetrics(socket, clientMetrics(sessionId));
      }

      expect(recordedClient).toHaveLength(1);
    });

    it('still accepts a row for a different turn on the same socket', () => {
      const { service, recordedClient } = makeService();
      const socket = new FakeSocket();
      const a = open(service, socket, 'turn-a');
      const b = open(service, socket, 'turn-b');

      service.recordClientMetrics(socket, clientMetrics(a));
      service.recordClientMetrics(socket, clientMetrics(b));

      expect(recordedClient.map((row) => row.sessionId)).toEqual([a, b]);
    });

    it('forgets a socket’s turns once it disconnects', () => {
      const { service, recordedClient } = makeService();
      const socket = new FakeSocket();
      const sessionId = open(service, socket);

      service.disconnect(socket);
      service.recordClientMetrics(socket, clientMetrics(sessionId));

      expect(recordedClient).toHaveLength(0);
    });
  });

  /**
   * Every way a turn can end now writes a row.
   *
   * `LivePreview` fires transcription and translation requests while the turn is
   * still open, so a turn that ends badly has already spent quota. The paths below
   * used to write nothing at all, which made requests-per-minute computed from the
   * log read LOWER than reality — and continuous capture is the mode that produces
   * the most of them.
   */
  describe('metrics on every termination path', () => {
    it('records a turn that carried no audio', async () => {
      const { service, recorded } = makeService();
      const socket = new FakeSocket();
      const sessionId = open(service, socket);

      await service.end(socket, sessionId);

      expect(socket.ofType('server.error')[0]).toMatchObject({
        code: 'no_audio',
      });
      expect(recorded).toHaveLength(1);
      expect(recorded[0]).toMatchObject({
        completed: false,
        reason: 'no_audio',
        inputBytes: 0,
      });
    });

    /**
     * The metrics row counts these turns; the log is what lets ONE missing
     * utterance be traced to this branch rather than to a blank transcript or a
     * refusal. That distinction could not be made for the two utterances that
     * went missing from the recorded conversations, because nothing named the
     * path at the moment it was taken.
     */
    it('says in the log that the turn ended with no audio', async () => {
      const warn = vi
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      const { service } = makeService();
      const socket = new FakeSocket();
      const sessionId = open(service, socket);

      await service.end(socket, sessionId);

      const line = warn.mock.calls
        .map(([message]) => String(message))
        .join('\n');
      expect(line).toContain('Turn ended with no audio');
      // The session id, because without it the line says a turn was lost but not
      // which one, and a conversation is a stream of them.
      expect(line).toContain(sessionId);
      expect(line).toContain('buffered=0B');
      warn.mockRestore();
    });

    it('records a turn cut off by the length cap', () => {
      const { service, recorded } = makeService();
      const socket = new FakeSocket();
      const sessionId = open(service, socket);

      // A payload past the whole-turn byte ceiling.
      const huge = Buffer.alloc(MAX_SAMPLE_RATE * 2 * 61).toString('base64');
      service.pushFrame(socket, frame({ sessionId, payload: huge }));

      expect(socket.ofType('server.error')[0]).toMatchObject({
        code: 'turn_too_long',
      });
      expect(recorded).toHaveLength(1);
      expect(recorded[0]).toMatchObject({
        completed: false,
        reason: 'turn_too_long',
      });
    });

    it('records a completed turn with no reason attached', async () => {
      const { service, recorded } = makeService();
      const socket = new FakeSocket();
      const sessionId = open(service, socket);
      service.pushFrame(socket, frame({ sessionId }));

      await service.end(socket, sessionId);

      expect(recorded).toHaveLength(1);
      expect(recorded[0]).toMatchObject({ completed: true });
      expect(recorded[0]?.reason).toBeUndefined();
    });
  });

  /**
   * The global ceiling is what makes this necessary.
   *
   * A turn used to live until `client.session.end` or a disconnect. With a per-socket
   * ceiling that only ever hurt the socket holding it; with a process-wide one, two
   * unauthenticated sockets sending six starts and nothing else deny the service to
   * everybody. `/ws/translate` takes no authentication, so introducing the global
   * ceiling obliged this.
   */
  describe('idle turn sweep', () => {
    const LATER = 60_000;

    it('closes a turn whose client sent a start and then nothing', () => {
      const { service, recorded } = makeService();
      const socket = new FakeSocket();
      const sessionId = open(service, socket);

      const closed = service.sweepIdleTurns(Date.now() + LATER);

      expect(closed).toBe(1);
      expect(socket.ofType('server.error')[0]).toMatchObject({
        code: 'turn_abandoned',
      });
      expect(socket.ofType('server.session.ended')[0]).toMatchObject({
        sessionId,
        reason: 'idle_timeout',
      });
      // Recorded like every other termination path — the live preview may already
      // have spent requests on it.
      expect(recorded).toHaveLength(1);
      expect(recorded[0]).toMatchObject({
        completed: false,
        reason: 'idle_timeout',
      });
    });

    it('frees the ceiling it was holding', () => {
      const { service } = makeService();
      const one = new FakeSocket();
      const two = new FakeSocket();
      for (const socket of [one, two]) {
        open(service, socket, 'a');
        open(service, socket, 'b');
        open(service, socket, 'c');
      }
      const three = new FakeSocket();
      // Global ceiling reached, so a third client gets nothing.
      service.start(
        three,
        { languagePair: { source: 'vi', target: 'en' }, voiceGender: 'female' },
        't',
      );
      expect(three.ofType('server.error')[0]).toMatchObject({
        code: 'too_many_turns',
      });

      expect(service.sweepIdleTurns(Date.now() + LATER)).toBe(6);

      service.start(
        three,
        { languagePair: { source: 'vi', target: 'en' }, voiceGender: 'female' },
        't2',
      );
      expect(three.ofType('server.session.ready')).toHaveLength(1);
    });

    it('leaves a turn alone while frames are still arriving', () => {
      const { service } = makeService();
      const socket = new FakeSocket();
      const sessionId = open(service, socket);

      // A frame at the later instant means the client is plainly still there.
      vi.spyOn(Date, 'now').mockReturnValue(Date.now() + LATER);
      service.pushFrame(socket, frame({ sessionId }));
      const closed = service.sweepIdleTurns(Date.now());
      vi.spyOn(Date, 'now').mockRestore();

      expect(closed).toBe(0);
      expect(socket.ofType('server.session.ended')).toHaveLength(0);
    });

    // A translating turn is doing work with a measured tail of up to ~9s and closes
    // itself. Sweeping it would discard an answer the listener is waiting for.
    it('never closes a turn that is translating', async () => {
      let release: (() => void) | undefined;
      const { service } = makeService({
        transcribeAndTranslate: vi.fn(
          () =>
            new Promise((resolve) => {
              release = () =>
                resolve({
                  sourceText: 'xin chào',
                  translations: { en: 'hello' },
                });
            }),
        ),
      });
      const socket = new FakeSocket();
      const sessionId = open(service, socket);
      service.pushFrame(socket, frame({ sessionId }));

      const turn = service.end(socket, sessionId);
      expect(service.sweepIdleTurns(Date.now() + LATER)).toBe(0);

      release?.();
      await turn;
      expect(socket.ofType('server.session.ended')[0]?.reason).toBe(
        'completed',
      );
    });

    it('does nothing when every turn is fresh', () => {
      const { service } = makeService();
      const socket = new FakeSocket();
      open(service, socket);

      expect(service.sweepIdleTurns(Date.now())).toBe(0);
    });
  });

  describe('guards that stay', () => {
    // Removing this would let two pipelines run on one turn: twice the quota,
    // two metrics rows, and the listener hearing the sentence twice.
    it('still refuses to end the same turn twice', async () => {
      const { service } = makeService();
      const socket = new FakeSocket();
      const sessionId = open(service, socket);
      service.pushFrame(socket, frame({ sessionId }));

      await service.end(socket, sessionId);
      await service.end(socket, sessionId);

      // The turn left the registry on the first end, so the second finds nothing
      // to end rather than starting a second pipeline over it.
      expect(socket.ofType('server.session.ended')).toHaveLength(1);
      expect(
        socket
          .ofType('server.error')
          .some(
            (e) => e.code === 'session_busy' || e.code === 'no_active_session',
          ),
      ).toBe(true);
    });

    // Removing this would let a frame append to a buffer that end() is already
    // reading across an await, making usableSpeculation() and every metrics row
    // for the turn nondeterministic.
    it('still refuses a frame that arrives after the turn began translating', async () => {
      let release: (() => void) | undefined;
      const { service } = makeService({
        transcribeAndTranslate: vi.fn(
          () =>
            new Promise((resolve) => {
              release = () =>
                resolve({
                  sourceText: 'xin chào',
                  translations: { en: 'hello' },
                });
            }),
        ),
      });
      const socket = new FakeSocket();
      const sessionId = open(service, socket);
      service.pushFrame(socket, frame({ sessionId, sequence: 0 }));

      const turn = service.end(socket, sessionId);
      service.pushFrame(socket, frame({ sessionId, sequence: 1 }));

      expect(socket.ofType('server.error')[0]).toMatchObject({
        code: 'session_busy',
      });

      release?.();
      await turn;
    });
  });

  // Finishing a turn for a client that left costs real translation quota and
  // writes to a closed socket.
  it('abandons a turn whose socket disconnected while translating', async () => {
    let release: (() => void) | undefined;
    const { service, synthesize, recorded } = makeService({
      transcribeAndTranslate: vi.fn(
        () =>
          new Promise((resolve) => {
            release = () =>
              resolve({
                sourceText: 'xin chào',
                translations: { en: 'Hello, how are you?' },
              });
          }),
      ),
    });
    const socket = new FakeSocket();
    const sessionId = open(service, socket);
    service.pushFrame(socket, frame({ sessionId }));

    const turn = service.end(socket);
    service.disconnect(socket);
    release?.();
    await turn;

    expect(synthesize).not.toHaveBeenCalled();
    expect(socket.ofType('server.transcript.final')).toHaveLength(0);
    // Nothing was synthesized and nothing was said, but the translation request
    // was made and has to appear in the log that requests-per-minute is computed
    // from.
    expect(recorded).toHaveLength(1);
    expect(recorded[0]).toMatchObject({
      completed: false,
      reason: 'abandoned',
    });
  });

  it('forgets a socket that dropped mid-turn', async () => {
    const { service } = makeService();
    const socket = new FakeSocket();
    const sessionId = open(service, socket);
    service.pushFrame(socket, frame({ sessionId }));

    service.disconnect(socket);
    await service.end(socket);

    expect(socket.ofType('server.error')[0]).toMatchObject({
      code: 'no_active_session',
    });
  });

  // Everything above drives the service through its public API and passes
  // whether or not several of its guards exist. Each test below was written
  // against a build with the matching guard deleted, and seen to fail there
  // first — a guard nothing can fail over is a guard the next refactor removes.
  describe('guards no other test would miss', () => {
    /** Let a fire-and-forget read settle without reaching for timers. */
    const settle = () => new Promise((resolve) => setImmediate(resolve));

    /**
     * Sized from the contract's ceiling rather than the rate the frame reports,
     * exactly as the service does — a cap scaled by a client-supplied number is
     * not a cap.
     */
    const MAX_TURN_BYTES = MAX_SAMPLE_RATE * 1 * 2 * 60;

    it('ends an over-long turn AND forgets it', async () => {
      const { service } = makeService();
      const socket = new FakeSocket();
      const sessionId = open(service, socket);

      service.pushFrame(
        socket,
        frame({
          sessionId,
          payload: Buffer.alloc(MAX_TURN_BYTES + 2).toString('base64'),
        }),
      );

      expect(socket.ofType('server.error')[0]).toMatchObject({
        code: 'turn_too_long',
      });
      expect(socket.ofType('server.session.ended')[0]?.reason).toBe(
        'turn_too_long',
      );

      // The registry entry has to go with the event. Reporting the cap while
      // still holding the turn would keep 5.76MB alive and leave the client
      // able to run the whole pipeline on it afterwards.
      await service.end(socket);
      expect(socket.ofType('server.error')[1]).toMatchObject({
        code: 'no_active_session',
      });
    });

    it('refuses a frame that arrives after the turn started translating', async () => {
      let release: (() => void) | undefined;
      const { service, transcribe } = makeService({
        transcribeAndTranslate: vi.fn(
          () =>
            new Promise((resolve) => {
              release = () =>
                resolve({
                  sourceText: 'xin chào',
                  translations: { en: 'hello' },
                });
            }),
        ),
      });
      const socket = new FakeSocket();
      const sessionId = open(service, socket);
      service.pushFrame(socket, frame({ sessionId, sequence: 0 }));
      const readsBefore = transcribe.mock.calls.length;

      const turn = service.end(socket); // the turn is now translating
      service.pushFrame(socket, frame({ sessionId, sequence: 1 }));

      expect(socket.ofType('server.error')[0]).toMatchObject({
        code: 'session_busy',
      });
      // Appending here would grow the buffer the endpoint is already reading.
      expect(transcribe.mock.calls.length).toBe(readsBefore);

      release?.();
      await turn;
    });

    it('refuses a frame in an encoding this path cannot decode', () => {
      const { service } = makeService();
      const socket = new FakeSocket();
      const sessionId = open(service, socket);

      service.pushFrame(socket, frame({ sessionId, encoding: 'opus' }));

      expect(socket.ofType('server.error')[0]).toMatchObject({
        code: 'unsupported_audio',
      });
    });

    // The turn may end, or the client may leave, while a decode is in the air.
    // `says nothing once the turn has moved on` covers the first; nothing
    // covered the second, and the two are caught by different guards.
    it('emits no partial transcript for a client that left mid-decode', async () => {
      let release!: (result: { text: string }) => void;
      const transcribe = vi.fn(
        () => new Promise<{ text: string }>((resolve) => (release = resolve)),
      );
      const { service } = makeService({ transcribe });
      const socket = new FakeSocket();
      const sessionId = open(service, socket);

      service.pushFrame(socket, frame({ sessionId }));
      expect(transcribe).toHaveBeenCalledTimes(1);

      service.disconnect(socket);
      release({ text: 'xin chào' });
      await settle();

      expect(socket.ofType('server.transcript.partial')).toHaveLength(0);
    });

    it('emits no live translation for a client that left mid-request', async () => {
      let release!: (text: string) => void;
      const { service, translate } = makeService({
        transcribe: vi
          .fn()
          .mockResolvedValue({ text: 'hôm qua tôi có đặt phòng' }),
        translate: vi.fn(
          () => new Promise<string>((resolve) => (release = resolve)),
        ),
      });
      const socket = new FakeSocket();

      await openTurnWithTwoReads(service, socket);
      expect(translate).toHaveBeenCalledTimes(1); // it really is in flight

      service.disconnect(socket);
      release('yesterday I booked a room');
      await settle();

      expect(socket.ofType('server.translation.partial')).toHaveLength(0);
    });

    it('stops synthesizing clauses once the client has gone', async () => {
      const spoken: string[] = [];
      const { service } = makeService({
        transcribeAndTranslate: vi.fn().mockResolvedValue({
          sourceText: 'a',
          translations: { en: 'Hello, how are you?' },
        }),
        synthesize: vi.fn((req: SynthesizeRequest) => {
          spoken.push(req.text);
          // The client goes while the first clause is being synthesized.
          service.disconnect(socket);
          return Promise.resolve({ bytes: ttsWav(200), mimeType: 'audio/wav' });
        }),
      });
      const socket = new FakeSocket();
      const sessionId = open(service, socket);
      service.pushFrame(socket, frame({ sessionId }));

      await service.end(socket);

      // Two clauses were split; only the first should have cost any CPU.
      expect(spoken).toEqual(['Hello,']);
    });

    // `payload` is a plain string in the contract, and the turn's sample rate is
    // fixed by the first frame regardless of how many bytes it carried — so a
    // buffer can exist while holding nothing. "Has audio" has to mean bytes.
    it('treats a frame carrying no bytes as no audio at all', async () => {
      const { service, transcribeAndTranslate } = makeService();
      const socket = new FakeSocket();
      const sessionId = open(service, socket);

      service.pushFrame(socket, frame({ sessionId, payload: '' }));

      // Guessing here would spend requests transcribing a bare WAV header.
      service.speculate(socket);
      expect(transcribeAndTranslate).not.toHaveBeenCalled();

      await service.end(socket);
      expect(socket.ofType('server.error')[0]).toMatchObject({
        code: 'no_audio',
      });
    });

    // A conversation is many turns over one socket, which no other test walks.
    it('opens a second turn on the same socket once the first completed', async () => {
      const { service } = makeService();
      const socket = new FakeSocket();

      const first = open(service, socket);
      service.pushFrame(socket, frame({ sessionId: first }));
      await service.end(socket);

      service.start(socket, {
        languagePair: { source: 'vi', target: 'en' },
        voiceGender: 'female',
      });

      const ready = socket.ofType('server.session.ready');
      expect(ready).toHaveLength(2);
      expect(ready[1]?.sessionId).not.toBe(first);
      expect(socket.ofType('server.error')).toHaveLength(0);
    });
  });

  // The fragment defect, from the server's side.
  //
  // A speaker who hesitates mid-sentence produces two-word turns, and each one
  // used to reach the translator alone. What these pin is not the prompt — that
  // is `openai-compatible-translation-provider.spec.ts` — but the three things only the
  // service can get wrong: that a turn's finished text becomes the next turn's
  // context, that it does so only once the turn actually has text, and that it
  // never crosses from one connection to another.
  describe('conversation context', () => {
    /** A pipeline that records what it was asked, and answers a given text. */
    const recording = (sourceTexts: string[]) => {
      const seen: TranslateTurnInput[] = [];
      let turn = 0;
      const transcribeAndTranslate = vi.fn((input: TranslateTurnInput) => {
        seen.push(input);
        const sourceText = sourceTexts[turn++] ?? '';
        return Promise.resolve({
          sourceText,
          translations: { en: sourceText ? 'translated' : '' },
        });
      });
      return { seen, transcribeAndTranslate };
    };

    const runTurn = async (
      service: TranslationSessionService,
      socket: FakeSocket,
    ) => {
      const sessionId = open(service, socket);
      service.pushFrame(socket, frame({ sessionId }));
      await service.end(socket);
    };

    it('hands the polish what was said before the turn, never the turn itself', async () => {
      const { transcribeAndTranslate } = recording([
        'Hôm nay nói về AI',
        'Ai sẽ thay thế lập trình viên',
      ]);
      const asked: TranslationPolishRequest[] = [];
      const polisher: TranslationPolisher = {
        name: 'fake',
        polish: (req) => {
          asked.push(req);
          return Promise.resolve(null);
        },
      };
      const { service } = makeService({ transcribeAndTranslate, polisher });
      const socket = new FakeSocket();

      await runTurn(service, socket);
      await runTurn(service, socket);

      expect(asked.map((req) => req.context)).toEqual([
        undefined,
        ['Hôm nay nói về AI'],
      ]);
    });

    it('sends no context on the first turn of a connection', async () => {
      const { seen, transcribeAndTranslate } = recording(['Tôi đề ra']);
      const { service } = makeService({ transcribeAndTranslate });
      await runTurn(service, new FakeSocket());

      expect(seen[0]?.context).toEqual([]);
    });

    it('carries a finished turn into the next turn of the same connection', async () => {
      // The measured boundary: pos 16 is a whole clause, pos 17 is "Tôi đề ra"
      // and means nothing without it.
      const { seen, transcribeAndTranslate } = recording([
        'Thật ra cái kế hoạch ờ mười năm thì tôi đang bị sớm quá so với những gì mà tôi',
        'Tôi đề ra',
      ]);
      const { service } = makeService({ transcribeAndTranslate });
      const socket = new FakeSocket();

      await runTurn(service, socket);
      await runTurn(service, socket);

      expect(seen[1]?.context).toEqual([
        'Thật ra cái kế hoạch ờ mười năm thì tôi đang bị sớm quá so với những gì mà tôi',
      ]);
    });

    it('accumulates in the order the turns finished, oldest first', async () => {
      const { seen, transcribeAndTranslate } = recording([
        'Nhưng mà cái mục tiêu mà tôi muốn làm thì',
        'Thì nó',
        'Nó còn xa lắm các bạn ạ',
      ]);
      const { service } = makeService({ transcribeAndTranslate });
      const socket = new FakeSocket();

      await runTurn(service, socket);
      await runTurn(service, socket);
      await runTurn(service, socket);

      expect(seen[2]?.context).toEqual([
        'Nhưng mà cái mục tiêu mà tôi muốn làm thì',
        'Thì nó',
      ]);
    });

    it('never carries one connection\u2019s speech into another', async () => {
      const { seen, transcribeAndTranslate } = recording(['Tôi đề ra', 'Đấy']);
      const { service } = makeService({ transcribeAndTranslate });

      await runTurn(service, new FakeSocket());
      await runTurn(service, new FakeSocket());

      expect(seen[1]?.context).toEqual([]);
    });

    it('drops a connection\u2019s history when the socket goes away', async () => {
      // Not merely tidiness: this endpoint takes no authentication, so a
      // conversation's transcript may not outlive the conversation.
      const { seen, transcribeAndTranslate } = recording(['Tôi đề ra', 'Đấy']);
      const { service } = makeService({ transcribeAndTranslate });
      const socket = new FakeSocket();

      await runTurn(service, socket);
      service.disconnect(socket);
      await runTurn(service, socket);

      expect(seen[1]?.context).toEqual([]);
    });

    it('gives a speculation the same context the final pass would get', async () => {
      // A usable speculation IS the answer the listener hears, so one built
      // without context would be the version that shipped.
      const { seen, transcribeAndTranslate } = recording([
        'Nhưng mà cái mục tiêu mà tôi muốn làm thì',
        'Thì nó',
      ]);
      const { service } = makeService({ transcribeAndTranslate });
      const socket = new FakeSocket();

      await runTurn(service, socket);

      const second = open(service, socket);
      service.pushFrame(socket, frame({ sessionId: second }));
      service.speculate(socket, second);
      await service.end(socket, second);

      expect(seen[1]?.context).toEqual([
        'Nhưng mà cái mục tiêu mà tôi muốn làm thì',
      ]);
    });

    /** Open a turn on `socket` and return its id. */
    const openTurn = (
      service: TranslationSessionService,
      socket: FakeSocket,
      continuesCut = false,
    ) => {
      service.start(socket, {
        languagePair: { source: 'vi', target: 'en' },
        voiceGender: 'female',
        ...(continuesCut ? { continuesCut } : {}),
      });
      const sessionId = socket.ofType('server.session.ready').at(-1)!.sessionId;
      service.pushFrame(socket, frame({ sessionId }));
      return sessionId;
    };

    it('tells the translator a turn continues a forced cut, on speculation and final alike', async () => {
      // Only the client knows its ceiling cut the previous turn; without this
      // the provider withholds context from any piece longer than a fragment.
      const { seen, transcribeAndTranslate } = recording([
        'một số quy định mới về định danh và xác thực điện tử',
        'bắt đầu có hiệu lực liên quan trực tiếp đến việc sử dụng tài khoản',
        'bắt đầu có hiệu lực liên quan trực tiếp đến việc sử dụng tài khoản',
      ]);
      const { service } = makeService({ transcribeAndTranslate });
      const socket = new FakeSocket();
      await service.end(socket, openTurn(service, socket));
      const second = openTurn(service, socket, true);
      service.speculate(socket, second);
      await service.end(socket, second);

      const continuation = seen.slice(1);
      expect(continuation.length).toBeGreaterThan(0);
      for (const input of continuation) {
        expect(input.continuesCut).toBe(true);
        expect(input.context?.at(-1)).toBe(
          'một số quy định mới về định danh và xác thực điện tử',
        );
      }
    });

    it('waits for the cut turn when it is still being translated', async () => {
      // The web client runs three turns at once: the continuation can end
      // while the turn it continues is still in its translation.
      const seen: TranslateTurnInput[] = [];
      let finishFirst!: () => void;
      const transcribeAndTranslate = vi.fn((input: TranslateTurnInput) => {
        seen.push(input);
        const sourceText =
          seen.length === 1 ? 'xác thực điện tử' : 'bắt đầu có hiệu lực';
        const answer = { sourceText, translations: { en: 'x' } };
        return seen.length === 1
          ? new Promise((resolve) => (finishFirst = () => resolve(answer)))
          : Promise.resolve(answer);
      });
      const { service } = makeService({ transcribeAndTranslate });
      const socket = new FakeSocket();
      const first = openTurn(service, socket);
      const firstDone = service.end(socket, first);
      const second = openTurn(service, socket, true);
      const secondDone = service.end(socket, second);
      await vi.waitFor(() =>
        expect(transcribeAndTranslate).toHaveBeenCalledTimes(1),
      );

      finishFirst();
      await Promise.all([firstDone, secondDone]);

      expect(seen[1]?.continuesCut).toBe(true);
      expect(seen[1]?.context?.at(-1)).toBe('xác thực điện tử');
    });

    /** A translator whose first call hangs until released; later calls answer at once. */
    const firstHangs = () => {
      const seen: TranslateTurnInput[] = [];
      let finishFirst!: () => void;
      const transcribeAndTranslate = vi.fn((input: TranslateTurnInput) => {
        seen.push(input);
        const answer = {
          sourceText:
            seen.length === 1 ? 'xác thực điện tử' : 'bắt đầu có hiệu lực',
          translations: { en: 'x' },
        };
        return seen.length === 1
          ? new Promise((resolve) => (finishFirst = () => resolve(answer)))
          : Promise.resolve(answer);
      });
      return { seen, transcribeAndTranslate, finish: () => finishFirst() };
    };

    it('reuses a speculation that went out standalone without waiting on the cut turn again', async () => {
      // The speculation already waited PREDECESSOR_WAIT_MS for the cut turn and
      // went out without it. Reusing it sends nothing, so waiting on that turn a
      // second time would only hold this one.
      const { seen, transcribeAndTranslate, finish } = firstHangs();
      const { service } = makeService({ transcribeAndTranslate });
      const socket = new FakeSocket();
      const firstDone = service.end(socket, openTurn(service, socket));
      const second = openTurn(service, socket, true);
      service.speculate(socket, second);
      await vi.waitFor(
        () => expect(transcribeAndTranslate).toHaveBeenCalledTimes(2),
        { timeout: 3_000 },
      );

      let ended = false;
      const secondDone = service.end(socket, second).then(() => {
        ended = true;
      });
      await vi.waitFor(() => expect(ended).toBe(true), { timeout: 500 });

      expect(transcribeAndTranslate).toHaveBeenCalledTimes(2);
      expect(seen[1]?.continuesCut).toBe(false);
      finish();
      await Promise.all([firstDone, secondDone]);
    }, 10_000);

    it('files a continuation whose client left during the wait as abandoned, and never sends it', async () => {
      const { transcribeAndTranslate, finish } = firstHangs();
      const { service, recorded } = makeService({ transcribeAndTranslate });
      const socket = new FakeSocket();
      const firstDone = service.end(socket, openTurn(service, socket));
      const second = openTurn(service, socket, true);
      // Deferred behind the cut turn, then taken by `end()` as the reusable guess.
      service.speculate(socket, second);
      const secondDone = service.end(socket, second);
      await vi.waitFor(() =>
        expect(transcribeAndTranslate).toHaveBeenCalledTimes(1),
      );

      service.disconnect(socket);
      await secondDone;

      expect(transcribeAndTranslate).toHaveBeenCalledTimes(1);
      expect(recorded.map((row) => row.reason)).toEqual(['abandoned']);
      finish();
      await firstDone;
    });

    it('continues the cut turn, not whichever turn finished last', async () => {
      const seen: TranslateTurnInput[] = [];
      const finish: Array<() => void> = [];
      const transcribeAndTranslate = vi.fn((input: TranslateTurnInput) => {
        seen.push(input);
        const sourceText = ['câu trước đó', 'xác thực điện tử', 'bắt đầu'][
          seen.length - 1
        ]!;
        return new Promise((resolve) =>
          finish.push(() => resolve({ sourceText, translations: { en: 'x' } })),
        );
      });
      const { service } = makeService({ transcribeAndTranslate });
      const socket = new FakeSocket();
      const older = service.end(socket, openTurn(service, socket));
      const cut = service.end(socket, openTurn(service, socket));
      const continuation = service.end(socket, openTurn(service, socket, true));
      await vi.waitFor(() => expect(finish).toHaveLength(2));

      // The cut turn finishes FIRST, then the older one: the latest to finish
      // is no longer the turn that was cut.
      finish[1]!();
      await vi.waitFor(() =>
        expect(transcribeAndTranslate).toHaveBeenCalledTimes(3),
      );
      finish[0]!();
      finish[2]!();
      await Promise.all([older, cut, continuation]);

      expect(seen[2]?.continuesCut).toBe(true);
      expect(seen[2]?.context?.at(-1)).toBe('xác thực điện tử');
    });

    it('stands alone when the cut turn heard nothing', async () => {
      const { seen, transcribeAndTranslate } = recording([
        '',
        'bắt đầu có hiệu lực',
      ]);
      const { service } = makeService({ transcribeAndTranslate });
      const socket = new FakeSocket();
      await service.end(socket, openTurn(service, socket));
      await service.end(socket, openTurn(service, socket, true));

      expect(seen[1]?.continuesCut).toBe(false);
    });

    it('says nothing of a cut for a turn the client did not flag', async () => {
      const { seen, transcribeAndTranslate } = recording(['Tôi đề ra']);
      const { service } = makeService({ transcribeAndTranslate });
      await runTurn(service, new FakeSocket());

      expect(seen[0]?.continuesCut).toBe(false);
    });
  });
});

/**
 * The speaker vector, which is an enhancement bolted to a translator and must
 * never behave like part of it.
 *
 * Timing is asserted structurally rather than by the clock. A wall-clock
 * assertion in CI flakes, a flaky guard gets deleted, and the defect it guarded
 * — an embedding awaited in the wrong place, so it runs after the transcript
 * instead of beside it — ships looking exactly like working code, only slower.
 */
describe('speaker embedding', () => {
  const openAsking = (
    service: TranslationSessionService,
    socket: FakeSocket,
  ): string => {
    service.start(socket, {
      languagePair: { source: 'vi', target: 'en' },
      voiceGender: 'female',
      embedSpeaker: true,
    });
    return socket.ofType('server.session.ready').at(-1)!.sessionId;
  };

  const speak = async (
    service: TranslationSessionService,
    socket: FakeSocket,
    sessionId: string,
  ) => {
    service.pushFrame(socket, frame({ sessionId, sequence: 0 }));
    await service.end(socket);
  };

  it('is not requested for a client that did not ask', async () => {
    // The half that protects a tab loaded before this event existed: it never
    // asks, so it is never sent something its contract cannot parse.
    const { service, embedSpeaker } = makeService();
    const socket = new FakeSocket();
    const sessionId = open(service, socket);

    await speak(service, socket, sessionId);

    expect(embedSpeaker).not.toHaveBeenCalled();
    expect(socket.ofType('server.turn.embedding')).toHaveLength(0);
  });

  it('starts beside the translation rather than after it', async () => {
    // The defect this exists to catch is invisible: everything still works, the
    // turn is just slower by the whole cost of an embedding. So the assertion is
    // that the call was made while the translation was still pending.
    let embedCalledDuringTranslation = false;
    let releaseTranslation!: (value: unknown) => void;
    const translationPending = new Promise((resolve) => {
      releaseTranslation = resolve;
    });

    const transcribeAndTranslate = vi.fn(async () => {
      await translationPending;
      return {
        sourceText: 'xin chào',
        translations: { en: 'hello' },
      };
    });
    const embedSpeaker = vi.fn(async () => {
      embedCalledDuringTranslation = true;
      return { vector: [0.6, 0.8], dim: 2, speechMs: 1480 };
    });

    const { service } = makeService({ transcribeAndTranslate, embedSpeaker });
    const socket = new FakeSocket();
    const sessionId = openAsking(service, socket);
    service.pushFrame(socket, frame({ sessionId, sequence: 0 }));

    const finished = service.end(socket);
    await Promise.resolve();
    expect(embedCalledDuringTranslation).toBe(true);

    releaseTranslation(undefined);
    await finished;
    // Starting early must not cost the turn: it still completes and carries the
    // vector the sidecar answered with.
    expect(socket.ofType('server.error')).toHaveLength(0);
    expect(socket.ofType('server.turn.embedding')).toHaveLength(1);
  });

  it('sends the vector after the transcript, never before it', async () => {
    const { service } = makeService();
    const socket = new FakeSocket();

    await speak(service, socket, openAsking(service, socket));

    const types = socket.events.map((event) => event.type);
    expect(types.indexOf('server.turn.embedding')).toBeGreaterThan(
      types.indexOf('server.transcript.final'),
    );
    const [event] = socket.ofType('server.turn.embedding');
    expect(event).toMatchObject({ vector: [0.6, 0.8], dim: 2 });
    expect(event?.audioMs).toBeGreaterThan(0);
    // Forwarded from the sidecar, not derived from the buffer. A turn under the
    // client's floor is withheld from the clusterer, so an emit that dropped
    // this field would silently take attribution dark.
    expect(event?.speechMs).toBe(1480);
  });

  it('lets the turn finish when the sidecar fails', async () => {
    // Attribution is an enhancement on a translator. A sidecar that is down
    // costs a label, not a translation.
    const embedSpeaker = vi.fn().mockResolvedValue(null);
    const { service } = makeService({ embedSpeaker });
    const socket = new FakeSocket();

    await speak(service, socket, openAsking(service, socket));

    expect(socket.ofType('server.turn.embedding')).toHaveLength(0);
    expect(socket.ofType('server.transcript.final')).toHaveLength(1);
    expect(socket.ofType('server.session.ended')).toHaveLength(1);
  });
});

describe('splitting a turn where the voice changes', () => {
  // Two voices told apart by loudness, because the fakes below have to decide
  // "who" from nothing but the audio they are handed — which is also all the
  // server has.
  const QUIET = 6000;
  const LOUD = 16000;
  const stretch = (amplitude: number, ms: number): number[] =>
    Array.from({ length: (SAMPLE_RATE * ms) / 1000 }, (_, i) =>
      amplitude === 0 ? (i % 3) - 1 : Math.round(amplitude * Math.sin(i / 5)),
    );
  const pcmOf = (...samples: number[][]): string => {
    const all = samples.flat();
    const buffer = Buffer.alloc(all.length * 2);
    all.forEach((v, i) => buffer.writeInt16LE(v, i * 2));
    return buffer.toString('base64');
  };
  /** The loudest sample in a WAV the pipeline was handed: which voice it holds. */
  const peakOf = (wav: Uint8Array): number => {
    const body = Buffer.from(wav).subarray(44);
    let peak = 0;
    for (let i = 0; i + 1 < body.length; i += 2)
      peak = Math.max(peak, Math.abs(body.readInt16LE(i)));
    return peak;
  };
  const twoVoices = pcmOf(
    stretch(QUIET, 1000),
    stretch(0, 400),
    stretch(LOUD, 1000),
  );
  const oneVoice = pcmOf(
    stretch(QUIET, 1000),
    stretch(0, 400),
    stretch(QUIET, 1000),
  );

  const fakes = () => ({
    embedSpeaker: vi.fn(async ({ audio }: TranslateTurnInput) => ({
      vector: peakOf(audio) > 10000 ? [0, 1] : [1, 0],
      dim: 2,
      speechMs: 900,
    })),
    transcribe: vi.fn(async ({ audio }: TranslateTurnInput) => ({
      text: peakOf(audio) > 10000 ? 'second voice' : 'first voice',
    })),
    translateAll: vi.fn(
      async ({ text, targets }: { text: string; targets: readonly string[] }) =>
        Object.fromEntries(targets.map((target) => [target, `<${text}>`])),
    ),
    restoreDisplay: vi.fn(
      async (text: string) => `${text[0]!.toUpperCase()}${text.slice(1)}.`,
    ),
  });

  const run = async (
    payload: string,
    overrides: Partial<Harness> = {},
    {
      splitSpeakers = true,
      speculate = false,
      socket = new FakeSocket(),
      continuesCut,
      repairDisplay,
      afterATurn = false,
    }: {
      splitSpeakers?: boolean;
      speculate?: boolean;
      socket?: FakeSocket;
      continuesCut?: boolean;
      repairDisplay?: boolean;
      /** Run one ordinary turn on the same socket first, for a continuation to continue. */
      afterATurn?: boolean;
    } = {},
  ) => {
    const harness = makeService({ ...fakes(), ...overrides });
    if (afterATurn) {
      harness.service.start(socket, {
        languagePair: { source: 'vi', target: 'en' },
        voiceGender: 'female',
      });
      const first = socket.ofType('server.session.ready').at(-1)!.sessionId;
      harness.service.pushFrame(socket, frame({ sessionId: first }));
      await harness.service.end(socket, first);
    }
    harness.service.start(socket, {
      languagePair: { source: 'vi', target: 'en' },
      voiceGender: 'female',
      embedSpeaker: true,
      splitSpeakers,
      continuesCut,
      repairDisplay,
    });
    const sessionId = socket.ofType('server.session.ready').at(-1)!.sessionId;
    harness.service.pushFrame(socket, frame({ sessionId, payload }));
    if (speculate) harness.service.speculate(socket, sessionId);
    await harness.service.end(socket, sessionId);
    return { ...harness, socket, sessionId };
  };
  /** Longer than either piece: the whole turn's audio, as the recognizer is handed it. */
  const isWholeTurn = (audio: Uint8Array) =>
    audio.byteLength > SAMPLE_RATE * 2 * 2;

  it("decides a split turn's language once for the whole turn", async () => {
    const asked: {
      whole: boolean;
      language: string;
      candidates?: readonly string[];
    }[] = [];
    const transcribe = vi.fn(
      async ({
        audio,
        language,
        candidates,
        minSpeechMs,
      }: TranslateTurnInput & { language: string }) => {
        // The live preview re-reads the turn too, ungated; only the final's
        // recognitions carry the speech floor.
        if (minSpeechMs !== undefined)
          asked.push({ whole: isWholeTurn(audio), language, candidates });
        return {
          text: peakOf(audio) > 10000 ? 'second voice' : 'first voice',
          ...(candidates
            ? { heard: { language: 'en' as const, confidence: 0.97 } }
            : {}),
        };
      },
    );
    const socket = new FakeSocket();
    const harness = makeService({
      ...fakes(),
      transcribe,
      identifiable: ['vi', 'en'],
    });
    harness.service.start(socket, {
      languagePair: { source: 'vi', target: 'en' },
      voiceGender: 'female',
      embedSpeaker: true,
      splitSpeakers: true,
      twoWay: true,
    });
    const sessionId = socket.ofType('server.session.ready').at(-1)!.sessionId;
    harness.service.pushFrame(socket, frame({ sessionId, payload: twoVoices }));
    await harness.service.end(socket, sessionId);

    // Asked which language once, on the whole turn; every piece is then read
    // in that language and nothing else.
    expect(asked.filter((call) => call.candidates !== undefined)).toEqual([
      { whole: true, language: 'vi', candidates: ['vi', 'en'] },
    ]);
    expect(
      asked.filter((call) => !call.whole).map((call) => call.language),
    ).toEqual(['en', 'en']);
    const finals = socket.ofType('server.transcript.final');
    expect(finals.map((f) => f.segment.sourceLanguages)).toEqual([
      ['en'],
      ['en'],
    ]);
  });

  it('sends each voice as its own final, joined to the turn it came from', async () => {
    const { socket, sessionId } = await run(twoVoices);

    const finals = socket.ofType('server.transcript.final');
    expect(finals.map((f) => f.sessionId)).toEqual([
      `${sessionId}#0`,
      `${sessionId}#1`,
    ]);
    expect(finals.map((f) => f.segment.sourceText)).toEqual([
      'first voice',
      'second voice',
    ]);
    expect(finals.map((f) => f.segment.sessionId)).toEqual([
      `${sessionId}#0`,
      `${sessionId}#1`,
    ]);
    expect(finals[0]!.split).toMatchObject({
      parentSessionId: sessionId,
      index: 0,
      count: 2,
      startMs: 0,
    });
    expect(finals[1]!.split).toMatchObject({
      parentSessionId: sessionId,
      index: 1,
      count: 2,
      endMs: 2400,
    });
    // The cut lands inside the pause, and the two pieces meet there.
    expect(finals[0]!.split!.endMs).toBe(finals[1]!.split!.startMs);
    expect(finals[0]!.split!.endMs).toBeGreaterThan(1000);
    expect(finals[0]!.split!.endMs).toBeLessThan(1400);
  });

  it('gives each piece its own vector, after all the lines are out', async () => {
    const { socket, sessionId } = await run(twoVoices);

    const vectors = socket.ofType('server.turn.embedding');
    expect(vectors.map((v) => [v.sessionId, v.vector])).toEqual([
      [`${sessionId}#0`, [1, 0]],
      [`${sessionId}#1`, [0, 1]],
    ]);
    const types = socket.events.map((e) => e.type);
    expect(types.lastIndexOf('server.transcript.final')).toBeLessThan(
      types.indexOf('server.turn.embedding'),
    );
  });

  it("gives a short opening the previous turn's voice when it sounds like it", async () => {
    // "…discuss it with | friends. — Absolutely…": the ceiling cut the first
    // speaker's last word into the next turn, right before the other answers.
    const socket = new FakeSocket();
    const harness = makeService({
      ...fakes(),
      // A short clip gets a vector of its own that leans the first voice's way
      // without matching it, so a vector that comes out EXACTLY [1, 0] for the
      // opening can only be the previous turn's.
      embedSpeaker: vi.fn(async ({ audio }: TranslateTurnInput) => ({
        vector:
          audio.byteLength < SAMPLE_RATE
            ? [0.9, 0.1]
            : peakOf(audio) > 10000
              ? [0, 1]
              : [1, 0],
        dim: 2,
        speechMs: 900,
      })),
    });
    const turn = async (payload: string) => {
      harness.service.start(socket, {
        languagePair: { source: 'vi', target: 'en' },
        voiceGender: 'female',
        embedSpeaker: true,
        splitSpeakers: true,
      });
      const sessionId = socket.ofType('server.session.ready').at(-1)!.sessionId;
      harness.service.pushFrame(socket, frame({ sessionId, payload }));
      await harness.service.end(socket, sessionId);
      return sessionId;
    };

    await turn(pcmOf(stretch(QUIET, 1500)));
    const second = await turn(
      pcmOf(stretch(QUIET, 300), stretch(0, 500), stretch(LOUD, 1500)),
    );

    const vectors = socket
      .ofType('server.turn.embedding')
      .filter((v) => v.sessionId.startsWith(second));
    expect(vectors.map((v) => [v.sessionId, v.vector])).toEqual([
      [`${second}#0`, [1, 0]],
      [`${second}#1`, [0, 1]],
    ]);
  });

  describe('a short closing before the next voice', () => {
    // "…training our brains. | Perfect." — the second voice's first word.
    const answerThenTail = pcmOf(
      stretch(LOUD, 1500),
      stretch(0, 500),
      stretch(QUIET, 400),
    );
    const open = (
      harness: ReturnType<typeof makeService>,
      socket: FakeSocket,
      payload: string,
    ) => {
      harness.service.start(socket, {
        languagePair: { source: 'vi', target: 'en' },
        voiceGender: 'female',
        embedSpeaker: true,
        splitSpeakers: true,
      });
      const sessionId = socket.ofType('server.session.ready').at(-1)!.sessionId;
      harness.service.pushFrame(socket, frame({ sessionId, payload }));
      return sessionId;
    };
    const tailVector = (socket: FakeSocket, sessionId: string) =>
      socket
        .ofType('server.turn.embedding')
        .find((v) => v.sessionId === `${sessionId}#1`)?.vector;

    it("takes the next turn's voice when that turn is already open", async () => {
      const socket = new FakeSocket();
      const harness = makeService(fakes());
      const first = open(harness, socket, answerThenTail);
      const second = open(harness, socket, pcmOf(stretch(QUIET, 1500)));
      const ending = harness.service.end(socket, first);
      await harness.service.end(socket, second);
      await ending;

      // Split, with the closing's words out as its own line at once…
      expect(
        socket
          .ofType('server.transcript.final')
          .filter((f) => f.sessionId.startsWith(first))
          .map((f) => f.sessionId),
      ).toEqual([`${first}#0`, `${first}#1`]);
      // …and its label the second voice's, not the first piece's.
      expect(tailVector(socket, first)).toEqual([1, 0]);
    });

    it("keeps its own turn's voice when nothing is open after it", async () => {
      const { socket, sessionId } = await run(answerThenTail);
      expect(tailVector(socket, sessionId)).toEqual([0, 1]);
    });
  });

  it('leaves a short opening with its turn when there is no previous voice', async () => {
    const { socket, sessionId } = await run(
      pcmOf(stretch(QUIET, 300), stretch(0, 500), stretch(LOUD, 1500)),
    );
    expect(
      socket.ofType('server.transcript.final').map((f) => f.sessionId),
    ).toEqual([sessionId]);
  });

  describe('retranslating a block', () => {
    const finalIds = (socket: FakeSocket) =>
      socket.ofType('server.transcript.final').map((f) => f.sessionId);

    it('translates finished segments again as one text', async () => {
      const { service, socket, translateAll } = await run(
        oneVoice,
        {},
        {
          afterATurn: true,
          splitSpeakers: false,
        },
      );
      const ids = finalIds(socket);
      const sources = socket
        .ofType('server.transcript.final')
        .map((f) => f.segment.sourceText);
      translateAll.mockClear();

      await service.retranslateBlock(socket, ids);

      expect(translateAll).toHaveBeenCalledTimes(1);
      expect(translateAll.mock.calls[0]![0]).toMatchObject({
        text: sources.join(' '),
        source: 'vi',
        targets: ['en'],
      });
      expect(socket.ofType('server.block.translated')).toEqual([
        {
          type: 'server.block.translated',
          segmentIds: ids,
          translations: { en: `<${sources.join(' ')}>` },
        },
      ]);
    });

    it('accepts the pieces of a split turn by their own ids', async () => {
      const { service, socket, sessionId } = await run(twoVoices);

      await service.retranslateBlock(socket, [
        `${sessionId}#0`,
        `${sessionId}#1`,
      ]);

      expect(socket.ofType('server.block.translated')[0]!.translations).toEqual(
        { en: '<first voice second voice>' },
      );
    });

    it('answers empty for segments this connection did not produce', async () => {
      const { service, socket, translateAll } = await run(
        oneVoice,
        {},
        {
          afterATurn: true,
          splitSpeakers: false,
        },
      );
      const ids = finalIds(socket);
      const stranger = new FakeSocket();
      translateAll.mockClear();

      await service.retranslateBlock(stranger, ids);
      await service.retranslateBlock(socket, [ids[0]!, 'not-a-segment']);

      // Answered, so the client stops waiting; empty, so it keeps its pieces.
      expect(translateAll).not.toHaveBeenCalled();
      expect(
        stranger.ofType('server.block.translated').map((e) => e.translations),
      ).toEqual([{}]);
      expect(
        socket.ofType('server.block.translated').map((e) => e.translations),
      ).toEqual([{}]);
    });

    it('lets a grown block supersede itself without displacing another, answering every block', async () => {
      const { service, socket, translateAll } = await run(
        twoVoices,
        {},
        { afterATurn: true },
      );
      const [a, b, c] = finalIds(socket) as [string, string, string];
      let release!: () => void;
      translateAll.mockReset();
      translateAll.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            release = () => resolve({ en: 'first' });
          }),
      );
      translateAll.mockImplementation(async () => ({ en: 'later' }));

      const first = service.retranslateBlock(socket, [a, b]);
      void service.retranslateBlock(socket, [a, b]);
      void service.retranslateBlock(socket, [b, c]);
      void service.retranslateBlock(socket, [a, b, c]);
      void service.retranslateBlock(socket, [a, b, c]);
      // After the running block's seam has been read.
      await vi.waitFor(() => expect(translateAll).toHaveBeenCalledTimes(1));
      // The waiting `[a, b]` was replaced by its grown self and told so at once,
      // so the client stops waiting for a shape it will never get.
      expect(socket.ofType('server.block.translated')).toEqual([
        {
          type: 'server.block.translated',
          segmentIds: [a, b],
          translations: {},
        },
      ]);
      release();
      await first;

      // Then the running one, and one per waiting block: `[a, b, c]` took the
      // place of `[a, b]` (the identical re-ask merged into it), and `[b, c]`
      // was displaced by neither.
      const answers = socket.ofType('server.block.translated');
      expect(answers.map((e) => [e.segmentIds, e.translations])).toEqual([
        [[a, b], {}],
        [[a, b], { en: 'first' }],
        [[a, b, c], { en: 'later' }],
        [[b, c], { en: 'later' }],
      ]);
      expect(translateAll).toHaveBeenCalledTimes(3);
    });

    it('stops spending once its own budget is used up', async () => {
      const { service, socket, translateAll } = await run(
        oneVoice,
        {},
        {
          afterATurn: true,
          splitSpeakers: false,
        },
      );
      const ids = finalIds(socket);
      translateAll.mockClear();

      for (let i = 0; i < 13; i += 1) {
        await service.retranslateBlock(socket, ids, 'user-1');
      }

      expect(translateAll).toHaveBeenCalledTimes(12);
      expect(
        socket.ofType('server.block.translated').at(-1)!.translations,
      ).toEqual({});
    });
  });

  it('translates each piece with the one before it as context', async () => {
    const { translateAll } = await run(twoVoices);

    const calls = translateAll.mock.calls as [
      { text: string; context?: string[] },
    ][];
    const second = calls.find(([req]) => req.text === 'second voice')![0];
    expect(second.context).toEqual(['first voice']);
  });

  it('restores each piece for its own display', async () => {
    const { socket } = await run(twoVoices, {}, { repairDisplay: true });

    const finals = socket.ofType('server.transcript.final');
    expect(finals.map((f) => [f.segment.sourceText, f.display])).toEqual([
      ['first voice', 'First voice.'],
      ['second voice', 'Second voice.'],
    ]);
  });

  it('corrects each piece against the pieces before it, and shows the correction', async () => {
    // The pipeline has already guarded what it returns; this proves each
    // piece asks for its own, with its own second hearing, and its display
    // carries it.
    const correctTranscript = vi.fn(
      async (
        text: string,
        _language: string,
        _before: string[],
        _alternates?: string[],
      ) =>
        text === 'second voice'
          ? [{ heard: 'voice', said: 'choice', at: 1 }]
          : undefined,
    );
    // A translation that does not echo the source: one that spelled the heard
    // words would, rightly, keep them (`keepWhatTheTranslationSpelled`).
    const translateAll = vi.fn(
      async ({ targets }: { targets: readonly string[] }) =>
        Object.fromEntries(targets.map((target) => [target, 'translated'])),
    );
    const { socket } = await run(
      twoVoices,
      { correctTranscript, translateAll },
      { repairDisplay: true },
    );

    const calls = correctTranscript.mock.calls as [
      string,
      string,
      string[],
      string[] | undefined,
    ][];
    expect(calls.map(([text]) => text)).toEqual([
      'first voice',
      'second voice',
    ]);
    expect(calls[1]![2].at(-1)).toBe('first voice');
    expect(
      socket.ofType('server.transcript.final').map((f) => f.display),
    ).toEqual(['First voice.', 'Second choice.']);
  });

  it('hands each piece its own second hearing, asked for only with a display', async () => {
    const transcribe = vi.fn(async ({ audio }: TranslateTurnInput) => {
      const second = peakOf(audio) > 10000;
      return {
        text: second ? 'second voice' : 'first voice',
        alternates: [second ? 'second choice' : 'first choice'],
      };
    });
    const correctTranscript = vi.fn().mockResolvedValue(undefined);
    await run(
      twoVoices,
      { transcribe, correctTranscript },
      { repairDisplay: true },
    );

    const asked = transcribe.mock.calls.map(([input]) => input.alternates);
    // The live preview's re-read asks for none; the whole turn's final and
    // each piece's do.
    expect(asked).toEqual([undefined, true, true, true]);
    const corrected = correctTranscript.mock.calls as [
      string,
      string,
      string[],
      string[] | undefined,
    ][];
    expect(
      corrected.map(([text, , , alternates]) => [text, alternates]),
    ).toEqual([
      ['first voice', ['first choice']],
      ['second voice', ['second choice']],
    ]);

    transcribe.mockClear();
    await run(twoVoices, { transcribe });
    expect(
      transcribe.mock.calls.every(([input]) => input.alternates !== true),
    ).toBe(true);
  });

  it('asks for no correction when the client wants no display', async () => {
    const correctTranscript = vi.fn().mockResolvedValue(undefined);
    await run(twoVoices, { correctTranscript });

    expect(correctTranscript).not.toHaveBeenCalled();
  });

  it('restores the pieces one at a time, so they cannot refuse each other', async () => {
    // The sidecar runs one restore at a time and refuses one it cannot start
    // promptly; asked together, the second piece would lose its typesetting.
    let active = 0;
    let peak = 0;
    const restoreDisplay = vi.fn(async (text: string) => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 5));
      active -= 1;
      return `${text[0]!.toUpperCase()}${text.slice(1)}.`;
    });
    const { socket } = await run(
      twoVoices,
      { restoreDisplay },
      { repairDisplay: true },
    );

    expect(restoreDisplay).toHaveBeenCalledTimes(2);
    expect(peak).toBe(1);
    expect(
      socket.ofType('server.transcript.final').map((f) => f.display),
    ).toEqual(['First voice.', 'Second voice.']);
  });

  it('keeps the restore of a split that collapsed to one piece', async () => {
    const { socket } = await run(
      twoVoices,
      {
        transcribe: vi.fn(async ({ audio }: TranslateTurnInput) => ({
          text: peakOf(audio) > 10000 ? 'second voice' : '',
        })),
      },
      { repairDisplay: true },
    );

    const finals = socket.ofType('server.transcript.final');
    expect(finals.map((f) => f.display)).toEqual(['Second voice.']);
  });

  it('does not treat a new speaker as the continuation when the opening piece heard nothing', async () => {
    const { translateAll, restoreDisplay } = await run(
      twoVoices,
      {
        transcribe: vi.fn(async ({ audio }: TranslateTurnInput) => ({
          text: peakOf(audio) > 10000 ? 'second voice' : '',
        })),
      },
      { continuesCut: true, afterATurn: true, repairDisplay: true },
    );

    const calls = translateAll.mock.calls as [
      { text: string; continuesCut?: boolean },
    ][];
    expect(
      calls.find(([req]) => req.text === 'second voice')?.[0].continuesCut,
    ).toBe(false);
    const restoreCalls = restoreDisplay.mock.calls as [
      string,
      string,
      { context?: string },
    ][];
    expect(
      restoreCalls.find(([text]) => text === 'second voice')?.[2].context,
    ).toBeUndefined();
  });

  it('marks only the first piece as continuing a forced cut', async () => {
    // The piece after the voice change is a new speaker, not the rest of the
    // sentence the ceiling cut.
    const { translateAll } = await run(
      twoVoices,
      {},
      { continuesCut: true, afterATurn: true },
    );

    const calls = translateAll.mock.calls as [
      { text: string; continuesCut?: boolean },
    ][];
    const byText = Object.fromEntries(
      calls.map(([req]) => [req.text, req.continuesCut]),
    );
    expect(byText).toEqual({ 'first voice': true, 'second voice': false });
  });

  it('speaks the turn once, under its own id', async () => {
    const { socket, sessionId, synthesized } = await run(twoVoices);

    expect(synthesized.join(' ')).toBe('<first voice> <second voice>');
    expect(
      new Set(
        socket.ofType('server.audio.frame').map((f) => f.frame.sessionId),
      ),
    ).toEqual(new Set([sessionId]));
    expect(socket.ofType('server.session.ended')).toHaveLength(1);
  });

  it('leaves one voice whole, paying for one translation', async () => {
    const { socket, sessionId, translateAll, transcribeAndTranslate } =
      await run(oneVoice);

    const finals = socket.ofType('server.transcript.final');
    expect(finals).toHaveLength(1);
    expect(finals[0]!.sessionId).toBe(sessionId);
    expect(finals[0]!.split).toBeUndefined();
    expect(finals[0]!.segment.sourceText).toBe('first voice');
    expect(translateAll).toHaveBeenCalledTimes(1);
    expect(transcribeAndTranslate).not.toHaveBeenCalled();
  });

  it('never pays for a whole-turn translation it would throw away', async () => {
    const { translateAll, transcribeAndTranslate } = await run(twoVoices);

    // One per piece, and none for the whole turn.
    expect(translateAll).toHaveBeenCalledTimes(2);
    expect(transcribeAndTranslate).not.toHaveBeenCalled();
  });

  it('survives the whole-turn transcript failing while the split goes ahead', async () => {
    const transcribe = vi.fn(async ({ audio }: TranslateTurnInput) => {
      if (isWholeTurn(audio)) throw new Error('sidecar hiccup');
      return { text: peakOf(audio) > 10000 ? 'second voice' : 'first voice' };
    });
    const { socket } = await run(twoVoices, { transcribe });

    expect(socket.ofType('server.transcript.final')).toHaveLength(2);
    expect(socket.ofType('server.session.ended')).toHaveLength(1);
  });

  it('records a split turn whose client left as abandoned, and sends it nothing', async () => {
    const socket = new FakeSocket();
    // Filled once the service exists; the fake translator reaches it lazily.
    const holder: { service?: TranslationSessionService } = {};
    const translateAll = vi.fn(
      async ({
        text,
        targets,
      }: {
        text: string;
        targets: readonly string[];
      }) => {
        holder.service!.disconnect(socket);
        return Object.fromEntries(
          targets.map((target) => [target, `<${text}>`]),
        );
      },
    );
    const harness = makeService({ ...fakes(), translateAll });
    const { service } = harness;
    holder.service = service;
    service.start(socket, {
      languagePair: { source: 'vi', target: 'en' },
      voiceGender: 'female',
      embedSpeaker: true,
      splitSpeakers: true,
    });
    const sessionId = socket.ofType('server.session.ready').at(-1)!.sessionId;
    service.pushFrame(socket, frame({ sessionId, payload: twoVoices }));
    await service.end(socket);

    expect(socket.ofType('server.transcript.final')).toHaveLength(0);
    expect(harness.recorded[0]).toMatchObject({
      completed: false,
      reason: 'abandoned',
    });
  });

  it('does not credit a split turn to the speculation it set aside', async () => {
    const { socket, recorded } = await run(twoVoices, {}, { speculate: true });

    expect(socket.ofType('server.transcript.final')).toHaveLength(2);
    expect(recorded[0]?.speculationUsed).toBe(false);
  });

  it('uses the speculation when the turn turns out to be one voice', async () => {
    const { socket, recorded, translateAll } = await run(
      oneVoice,
      {},
      { speculate: true },
    );

    expect(
      socket.ofType('server.transcript.final')[0]!.segment.sourceText,
    ).toBe('xin chào');
    expect(recorded[0]?.speculationUsed).toBe(true);
    expect(translateAll).not.toHaveBeenCalled();
  });

  it('never splits for a client that did not ask', async () => {
    const { socket, embedSpeaker } = await run(
      twoVoices,
      {},
      { splitSpeakers: false },
    );

    expect(socket.ofType('server.transcript.final')).toHaveLength(1);
    // Only the whole turn's vector: the plan was never made.
    expect(embedSpeaker).toHaveBeenCalledTimes(1);
  });

  it('ships the surviving piece unsplit, under the parent id, when the other piece is heard as nothing', async () => {
    const transcribe = vi.fn(async ({ audio }: TranslateTurnInput) => ({
      text: peakOf(audio) > 10000 ? '' : 'first voice',
    }));
    const { socket, sessionId, transcribeAndTranslate } = await run(twoVoices, {
      transcribe,
    });

    // `count: 1` is not a shape the wire schema accepts, so the one survivor
    // ships as an ordinary, unsplit final — not `${sessionId}#0`.
    const finals = socket.ofType('server.transcript.final');
    expect(finals).toHaveLength(1);
    expect(finals[0]!.sessionId).toBe(sessionId);
    expect(finals[0]!.split).toBeUndefined();
    expect(finals[0]!.segment.sourceText).toBe('first voice');
    // Never the whole-turn path: the survivor already carries the turn's text,
    // so paying for a second transcript of the whole turn would be wasted.
    expect(transcribeAndTranslate).not.toHaveBeenCalled();

    // And the survivor's OWN vector, not the whole turn's — which still holds
    // the loud piece this turn dropped.
    const vectors = socket.ofType('server.turn.embedding');
    expect(vectors).toHaveLength(1);
    expect(vectors[0]).toMatchObject({ sessionId, vector: [1, 0] });
    // The SURVIVOR's own duration (the quiet run, roughly 1000-1400ms), not
    // the whole 2400ms turn — which still counts the loud piece this turn
    // dropped.
    expect(vectors[0]!.audioMs).toBeGreaterThan(900);
    expect(vectors[0]!.audioMs).toBeLessThan(1500);
  });

  it('drops a middle piece heard as nothing, keeping the survivors at their true position in the turn', async () => {
    // Three runs — quiet, loud, quiet — so the middle one groups as its own
    // voice and can be dropped without merging the two quiet survivors back
    // into one piece.
    const threeVoices = pcmOf(
      stretch(QUIET, 1000),
      stretch(0, 400),
      stretch(LOUD, 1000),
      stretch(0, 400),
      stretch(QUIET, 1000),
    );
    const transcribe = vi.fn(async ({ audio }: TranslateTurnInput) => ({
      text: peakOf(audio) > 10000 ? '' : 'first voice',
    }));
    const { socket, sessionId, translateAll, transcribeAndTranslate } =
      await run(threeVoices, { transcribe });

    const finals = socket.ofType('server.transcript.final');
    expect(finals.map((f) => f.sessionId)).toEqual([
      `${sessionId}#0`,
      `${sessionId}#1`,
    ]);
    expect(finals.map((f) => f.segment.sourceText)).toEqual([
      'first voice',
      'first voice',
    ]);
    expect(finals[0]!.split).toMatchObject({ index: 0, count: 2, startMs: 0 });
    expect(finals[1]!.split).toMatchObject({ index: 1, count: 2 });
    // The dropped middle piece leaves a real gap between the survivors' own
    // spans — they are NOT renumbered into two adjacent pieces.
    expect(finals[1]!.split!.startMs).toBeGreaterThan(
      finals[0]!.split!.endMs + 500,
    );

    const vectors = socket.ofType('server.turn.embedding');
    expect(vectors.map((v) => [v.sessionId, v.vector])).toEqual([
      [`${sessionId}#0`, [1, 0]],
      [`${sessionId}#1`, [1, 0]],
    ]);

    // Context is the SURVIVING pieces before this one — the dropped middle
    // piece said nothing and cannot be context for the piece after it.
    expect(translateAll).toHaveBeenCalledTimes(2);
    const contexts = (
      translateAll.mock.calls as [{ context?: string[] }][]
    ).map(([req]) => req.context);
    expect(contexts[0]).toEqual([]);
    expect(contexts[1]).toEqual(['first voice']);
    expect(transcribeAndTranslate).not.toHaveBeenCalled();
  });

  it('falls back to the whole turn when every piece is heard as nothing', async () => {
    const transcribe = vi.fn().mockResolvedValue({ text: '' });
    const { socket, sessionId } = await run(twoVoices, { transcribe });

    const finals = socket.ofType('server.transcript.final');
    expect(finals).toHaveLength(1);
    expect(finals[0]!.sessionId).toBe(sessionId);
    expect(finals[0]!.split).toBeUndefined();
    expect(finals[0]!.segment.sourceText).toBe('xin chào');
  });

  it('falls back to the whole turn when a piece fails to translate', async () => {
    // Pieces carry the turn's earlier pieces as context; the whole turn does not.
    const translateAll = vi.fn(
      async ({
        text,
        targets,
        context,
      }: {
        text: string;
        targets: readonly string[];
        context?: string[];
      }) => {
        if (context?.includes('first voice')) throw new Error('quota');
        return Object.fromEntries(
          targets.map((target) => [target, `<${text}>`]),
        );
      },
    );
    const { socket, sessionId } = await run(twoVoices, { translateAll });

    const finals = socket.ofType('server.transcript.final');
    expect(finals.map((f) => f.sessionId)).toEqual([sessionId]);
    expect(socket.ofType('server.session.ended')).toHaveLength(1);
  });
});

describe('streamed speech', () => {
  /** A backend stream yielding these chunks, then ending — or throwing. */
  const pcmStream = (chunks: Buffer[], failAfter?: Error) => ({
    encoding: 'pcm16' as const,
    sampleRate: TTS_SAMPLE_RATE,
    chunks: (async function* () {
      for (const chunk of chunks) yield new Uint8Array(chunk);
      if (failAfter) throw failAfter;
    })(),
  });

  const speech = (ms: number) =>
    Buffer.alloc(Math.round((TTS_SAMPLE_RATE * ms) / 1000) * 2, 1);

  const twoClauses = vi.fn().mockResolvedValue({
    sourceText: 'xin chào',
    translations: { en: 'Hello, how are you?' },
  });

  it('speaks the whole turn in one stream instead of clause by clause', async () => {
    const synthesizeStream = vi
      .fn()
      .mockResolvedValue(pcmStream([speech(320), speech(100)]));
    const { service, synthesize, recorded } = makeService({
      transcribeAndTranslate: twoClauses,
      synthesizeStream,
    });
    const socket = new FakeSocket();
    const sessionId = open(service, socket);
    service.pushFrame(socket, frame({ sessionId }));

    await service.end(socket);

    expect(synthesizeStream).toHaveBeenCalledTimes(1);
    expect(synthesizeStream.mock.calls[0]?.[0]).toMatchObject({
      text: 'Hello, how are you?',
      language: 'en',
      voiceGender: 'female',
    });
    expect(synthesize).not.toHaveBeenCalled();

    const frames = socket.ofType('server.audio.frame').map((e) => e.frame);
    // 320ms leaves at once as 200 + 120, never held back to fill a frame.
    expect(frames.map((f) => f.payload.length > 0)).toEqual([true, true, true]);
    expect(frames.map((f) => f.sequence)).toEqual([0, 1, 2]);
    expect(
      Buffer.concat(frames.map((f) => Buffer.from(f.payload, 'base64'))),
    ).toEqual(Buffer.concat([speech(320), speech(100)]));

    expect(socket.ofType('server.session.ended')[0]?.reason).toBe('completed');
    expect(recorded[0]).toMatchObject({
      completed: true,
      clauses: 1,
      ttsDelivery: 'stream',
    });
  });

  it('ends a turn that lost the engine queue without audio instead of failing it', async () => {
    const { service, synthesize, recorded } = makeService({
      transcribeAndTranslate: twoClauses,
      synthesizeStream: vi
        .fn()
        .mockRejectedValue(new SpeechEngineBusyException()),
    });
    const socket = new FakeSocket();
    const sessionId = open(service, socket);
    service.pushFrame(socket, frame({ sessionId }));

    await service.end(socket);

    // The transcript went out; no error event, no clause retry on the same
    // engine, and the reason says exactly why nothing was heard.
    expect(socket.ofType('server.transcript.final')).toHaveLength(1);
    expect(socket.ofType('server.error')).toEqual([]);
    expect(synthesize).not.toHaveBeenCalled();
    expect(socket.ofType('server.audio.frame')).toEqual([]);
    expect(socket.ofType('server.session.ended')[0]?.reason).toBe(
      'engine_busy',
    );
    expect(recorded[0]).toMatchObject({
      completed: false,
      reason: 'engine_busy',
      ttsDelivery: 'stream',
    });
  });

  it('ends a clause-path turn without further audio when the engine is busy', async () => {
    const synthesize = vi
      .fn()
      .mockResolvedValueOnce({
        bytes: ttsWav(100),
        mimeType: 'audio/wav',
      })
      .mockRejectedValueOnce(new SpeechEngineBusyException());
    const { service, recorded } = makeService({
      transcribeAndTranslate: twoClauses,
      synthesizeStream: vi.fn().mockResolvedValue(null),
      synthesize,
    });
    const socket = new FakeSocket();
    const sessionId = open(service, socket);
    service.pushFrame(socket, frame({ sessionId }));

    await service.end(socket);

    expect(synthesize).toHaveBeenCalledTimes(2);
    expect(socket.ofType('server.error')).toEqual([]);
    expect(socket.ofType('server.audio.frame').length).toBeGreaterThan(0);
    expect(socket.ofType('server.session.ended')[0]?.reason).toBe(
      'engine_busy',
    );
    expect(recorded[0]).toMatchObject({
      completed: false,
      reason: 'engine_busy',
      ttsDelivery: 'clauses',
    });
  });

  it('falls back to clauses when the backend has no stream', async () => {
    const { service, synthesize, synthesized, recorded } = makeService({
      transcribeAndTranslate: twoClauses,
      synthesizeStream: vi.fn().mockResolvedValue(null),
    });
    const socket = new FakeSocket();
    const sessionId = open(service, socket);
    service.pushFrame(socket, frame({ sessionId }));

    await service.end(socket);

    expect(synthesize).toHaveBeenCalledTimes(2);
    expect(synthesized).toEqual(['Hello,', 'how are you?']);
    expect(socket.ofType('server.session.ended')[0]?.reason).toBe('completed');
    expect(recorded[0]).toMatchObject({ clauses: 2, ttsDelivery: 'clauses' });
  });

  it('records a failure part-way through the stream as an error, not a completed turn', async () => {
    const { service, recorded } = makeService({
      synthesizeStream: vi
        .fn()
        .mockResolvedValue(
          pcmStream([speech(200)], new Error('Local TTS stream failed')),
        ),
    });
    const socket = new FakeSocket();
    const sessionId = open(service, socket);
    service.pushFrame(socket, frame({ sessionId }));

    await service.end(socket);

    expect(socket.ofType('server.session.ended')[0]?.reason).toBe('error');
    expect(recorded[0]).toMatchObject({ completed: false, reason: 'error' });
    // A turn that broke keeps the audio columns at the give-up fallback rather
    // than at the time its first chunk played, which would read as delivered.
    expect(recorded[0]?.firstAudioAtMs).toBe(recorded[0]?.translatedAtMs);
  });

  it('cancels a stream still queued at the backend when the client leaves', async () => {
    let signal: AbortSignal | undefined;
    const { service, recorded } = makeService({
      synthesizeStream: vi.fn((_req, s: AbortSignal) => {
        signal = s;
        service.disconnect(socket);
        // The provider reports the caller's abort as its own error class.
        return Promise.reject(new ProviderAbortedError('aborted by caller'));
      }),
    });
    const socket = new FakeSocket();
    const sessionId = open(service, socket);
    service.pushFrame(socket, frame({ sessionId }));

    await service.end(socket);

    expect(signal?.aborted).toBe(true);
    expect(recorded[0]).toMatchObject({
      completed: false,
      reason: 'abandoned',
    });
  });

  it('stops reading the stream once the client has gone', async () => {
    const socket = new FakeSocket();
    let pulled = 0;
    // Bound after the harness exists: the generator below is created eagerly.
    let leave = () => {};
    const { service, recorded } = makeService({
      synthesizeStream: vi.fn().mockResolvedValue({
        encoding: 'pcm16',
        sampleRate: TTS_SAMPLE_RATE,
        chunks: (async function* () {
          for (;;) {
            pulled += 1;
            if (pulled === 2) leave();
            yield new Uint8Array(speech(100));
          }
        })(),
      }),
    });
    leave = () => service.disconnect(socket);
    const sessionId = open(service, socket);
    service.pushFrame(socket, frame({ sessionId }));

    await service.end(socket);

    expect(pulled).toBe(2);
    expect(recorded[0]).toMatchObject({
      completed: false,
      reason: 'abandoned',
    });
  });

  it('completes a turn whose translation is blank without opening a stream', async () => {
    const synthesizeStream = vi.fn();
    const { service } = makeService({
      synthesizeStream,
      transcribeAndTranslate: vi.fn().mockResolvedValue({
        sourceText: 'ừm',
        translations: { en: '   ' },
      }),
    });
    const socket = new FakeSocket();
    const sessionId = open(service, socket);
    service.pushFrame(socket, frame({ sessionId }));

    await service.end(socket);

    expect(synthesizeStream).not.toHaveBeenCalled();
    expect(socket.ofType('server.session.ended')[0]?.reason).toBe('completed');
  });

  it('does not open a stream for a turn that asked for text only', async () => {
    const synthesizeStream = vi.fn();
    const { service } = makeService({ synthesizeStream });
    const socket = new FakeSocket();
    service.start(socket, {
      languagePair: { source: 'vi', target: 'en' },
      voiceGender: 'female',
      voiceOutput: false,
    });
    const sessionId = socket.ofType('server.session.ready')[0]!.sessionId;
    service.pushFrame(socket, frame({ sessionId }));

    await service.end(socket);

    expect(synthesizeStream).not.toHaveBeenCalled();
    expect(socket.ofType('server.session.ended')[0]?.reason).toBe('voice_off');
  });
});

/**
 * A durable proof that the fan-out actually reaches the provider.
 *
 * Every test above replaces `transcribeAndTranslate`/`translate` wholesale, so
 * none of them can see what happens INSIDE the pipeline when a turn has more
 * than one target — that is exactly what those mocks stand in for. This block
 * builds a REAL `PipelineTranslatorService` over a fake provider trio instead,
 * the same way `pipeline-translator.service.spec.ts` does, so the translation
 * provider's own call count is observable.
 */
describe('language fan-out (through the real pipeline)', () => {
  function realPipelineService(
    identifier: LanguageIdentifier,
    translate: Mock,
  ): {
    service: TranslationSessionService;
    stt: Mock;
    synthesize: Mock;
    synthesizeStream: Mock;
  } {
    const stt = vi.fn().mockResolvedValue({ text: 'xin chào', language: 'vi' });
    const synthesize = vi.fn().mockResolvedValue(new Uint8Array([1, 2, 3]));
    const synthesizeStream = vi.fn().mockResolvedValue(null);
    const trio = {
      stt: { name: 'fake-stt', transcribe: stt },
      translation: { name: 'fake-translation', translate },
      tts: {
        name: 'fake-tts',
        outputMimeType: 'audio/wav',
        synthesize,
        synthesizeStream,
      },
    };
    const providers = {
      makeProviders: () => trio,
    } as unknown as AiProvidersFactory;
    const pipeline = new RealPipelineTranslatorService(
      providers,
      new TextTranslationService(providers),
    );
    const metrics = {
      record: () => {},
      recordClient: () => {},
    } as unknown as TurnMetricsRecorder;
    const languageSupport = {
      refusal: () => null,
      identifiable: () => null,
    } as unknown as SpeechLanguageSupport;
    const service = new TranslationSessionService(
      pipeline,
      metrics,
      languageSupport,
      identifier,
      new TranslationMeter(new InMemoryCreditLedger()),
    );
    return { service, stt, synthesize, synthesizeStream };
  }

  it('translates into every target and speaks only the first, when the identifier reports a mixed turn', async () => {
    const translate = vi.fn(({ targetLanguage }: { targetLanguage: string }) =>
      Promise.resolve({ text: `<${targetLanguage}>` }),
    );
    const { service, synthesize, synthesizeStream } = realPipelineService(
      { identify: () => ['vi', 'en'] },
      translate,
    );
    const socket = new FakeSocket();
    const sessionId = open(service, socket);
    service.pushFrame(socket, frame({ sessionId }));

    await service.end(socket);

    // One request per target — vi and en — never one per turn.
    expect(translate).toHaveBeenCalledTimes(2);
    expect(
      translate.mock.calls.map(([req]) => req.targetLanguage).sort(),
    ).toEqual(['en', 'vi']);

    const [final] = socket.ofType('server.transcript.final');
    expect(final!.segment.translations).toEqual({ vi: '<vi>', en: '<en>' });
    expect(Object.keys(final!.segment.translations)).toHaveLength(2);

    // `spoken` is the first target in conversation order (`vi`) — TTS speaks
    // exactly that one clause, never one per target. `synthesizeStream` is
    // asked first (and here declines, per `realPipelineService`'s fake
    // backend), so the clause path is what actually carries the text.
    expect(synthesizeStream).toHaveBeenCalledTimes(1);
    expect(synthesize).toHaveBeenCalledTimes(1);
    expect(synthesize.mock.calls[0]![0]).toMatchObject({
      text: '<vi>',
      language: 'vi',
    });
  });

  it('asks the identifier once per turn, and runs the plan the language check saw', async () => {
    const translate = vi.fn(({ targetLanguage }: { targetLanguage: string }) =>
      Promise.resolve({ text: `<${targetLanguage}>` }),
    );
    // Answers differently on a second call, so a turn that re-derived its own
    // plan would translate into one target rather than the two approved.
    const identify = vi
      .fn<LanguageIdentifier['identify']>()
      .mockReturnValueOnce(['vi', 'en'])
      .mockReturnValue(['vi']);
    const { service } = realPipelineService({ identify }, translate);
    const socket = new FakeSocket();
    const sessionId = open(service, socket);
    service.pushFrame(socket, frame({ sessionId }));

    await service.end(socket);

    expect(identify).toHaveBeenCalledTimes(1);
    expect(translate).toHaveBeenCalledTimes(2);
  });

  it('makes exactly one translation request for the default, single-target turn', async () => {
    const translate = vi.fn().mockResolvedValue({ text: 'hello' });
    const { service } = realPipelineService(
      new DeclaredLanguageIdentifier(),
      translate,
    );
    const socket = new FakeSocket();
    const sessionId = open(service, socket);
    service.pushFrame(socket, frame({ sessionId }));

    await service.end(socket);

    expect(translate).toHaveBeenCalledTimes(1);
    const [final] = socket.ofType('server.transcript.final');
    expect(Object.keys(final!.segment.translations)).toEqual(['en']);
  });
});

/**
 * A turn asked to speak in more languages than its pair's target: a meeting
 * whose listeners speak several languages, served by one turn.
 */
describe('a turn voiced in several languages', () => {
  const multiTarget: SessionOptions = {
    languagePair: { source: 'vi', target: 'en' },
    voiceGender: 'female',
    alsoTranslateInto: ['zh'],
  };
  const bothTranslated = () =>
    vi.fn().mockResolvedValue({
      sourceText: 'xin chào',
      translations: { en: 'hello', zh: '你好' },
    });

  const startAndEnd = async (
    service: TranslationSessionService,
    socket: FakeSocket,
    options: SessionOptions = multiTarget,
    userId?: string,
  ) => {
    service.start(socket, options, undefined, userId);
    const sessionId = socket.ofType('server.session.ready').at(-1)!.sessionId;
    service.pushFrame(socket, frame({ sessionId }));
    await service.end(socket, sessionId);
    return sessionId;
  };

  const audioLangs = (socket: FakeSocket) =>
    socket.ofType('server.audio.frame').map((e) => e.lang);

  it('runs as one turn translated into and spoken in every voiced language, each frame tagged', async () => {
    const plans: TurnLanguagePlan[] = [];
    const transcribeAndTranslate = vi.fn(
      (_input: TranslateTurnInput, plan: TurnLanguagePlan) => {
        plans.push(plan);
        return Promise.resolve({
          sourceText: 'xin chào',
          translations: { en: 'hello', zh: '你好' },
        });
      },
    );
    const { service, synthesize } = makeService({ transcribeAndTranslate });
    const socket = new FakeSocket();

    await startAndEnd(service, socket);

    expect(socket.ofType('server.session.ready')).toHaveLength(1);
    expect(plans[0]).toMatchObject({
      targets: ['en', 'zh'],
      spoken: 'en',
      voiced: ['en', 'zh'],
    });
    const langs = audioLangs(socket);
    expect(langs.filter((lang) => lang === 'en')).toHaveLength(5);
    expect(langs.filter((lang) => lang === 'zh')).toHaveLength(5);
    expect(langs).toHaveLength(10);
    expect(
      (synthesize.mock.calls as [SynthesizeRequest][]).map(
        ([request]) => request.language,
      ),
    ).toEqual(['en', 'zh']);
    const [final] = socket.ofType('server.transcript.final');
    expect(final!.segment.translations).toEqual({ en: 'hello', zh: '你好' });
    expect(socket.ofType('server.session.ended')[0]?.reason).toBe('completed');
  });

  it('an extra language whose synthesis throws leaves the primary audio intact and reports nothing', async () => {
    const synthesize = vi.fn((request: SynthesizeRequest) =>
      request.language === 'zh'
        ? Promise.reject(new Error('zh engine down'))
        : Promise.resolve({ bytes: ttsWav(1000), mimeType: 'audio/wav' }),
    );
    const warn = vi.spyOn(Logger.prototype, 'warn');
    try {
      const { service, recorded } = makeService({
        transcribeAndTranslate: bothTranslated(),
        synthesize,
      });
      const socket = new FakeSocket();

      await startAndEnd(service, socket);

      expect(socket.ofType('server.error')).toHaveLength(0);
      expect(audioLangs(socket)).toEqual(Array<string>(5).fill('en'));
      expect(socket.ofType('server.session.ended')[0]?.reason).toBe(
        'completed',
      );
      expect(recorded[0]?.completed).toBe(true);
      expect(
        warn.mock.calls.filter(([message]) =>
          String(message).includes('speech in zh failed'),
        ),
      ).toHaveLength(1);
    } finally {
      warn.mockRestore();
    }
  });

  it('speaks no extra whose translation was left out, keeping the primary and the turn', async () => {
    const { service, synthesize } = makeService({
      transcribeAndTranslate: vi.fn().mockResolvedValue({
        sourceText: 'xin chào',
        translations: { en: 'hello' },
      }),
    });
    const socket = new FakeSocket();

    await startAndEnd(service, socket);

    expect(socket.ofType('server.error')).toHaveLength(0);
    expect(audioLangs(socket)).toEqual(Array<string>(5).fill('en'));
    expect(synthesize).toHaveBeenCalledTimes(1);
    const [final] = socket.ofType('server.transcript.final');
    expect(final!.segment.translations).toEqual({ en: 'hello' });
    expect(socket.ofType('server.session.ended')[0]?.reason).toBe('completed');
  });

  it('starts the extra language only after the primary has delivered its first clause', async () => {
    const order: string[] = [];
    class OrderedSocket extends FakeSocket {
      override send(data: string): void {
        super.send(data);
        const event = this.events.at(-1)!;
        if (event.type === 'server.audio.frame')
          order.push(`frame ${event.lang}`);
      }
    }
    const synthesize = vi.fn((request: SynthesizeRequest) => {
      order.push(`synthesize ${request.language}`);
      return Promise.resolve({ bytes: ttsWav(400), mimeType: 'audio/wav' });
    });
    const { service } = makeService({
      transcribeAndTranslate: vi.fn().mockResolvedValue({
        sourceText: 'xin chào, bạn khỏe không',
        translations: { en: 'hello, how are you', zh: '你好，你好吗' },
      }),
      synthesize,
    });
    const socket = new OrderedSocket();

    await startAndEnd(service, socket);

    expect(order[0]).toBe('synthesize en');
    const firstExtra = order.indexOf('synthesize zh');
    expect(order.indexOf('frame en')).toBeGreaterThan(0);
    expect(firstExtra).toBeGreaterThan(order.indexOf('frame en'));
    expect(order).toContain('frame zh');
  });

  it('a single-target turn carries no lang on any frame', async () => {
    const { service } = makeService();
    const socket = new FakeSocket();

    await startAndEnd(service, socket, {
      languagePair: { source: 'vi', target: 'en' },
      voiceGender: 'female',
    });

    const frames = socket.ofType('server.audio.frame');
    expect(frames).toHaveLength(5);
    for (const event of frames) expect('lang' in event).toBe(false);
  });

  it('drops the voice of an extra the speech engine cannot speak, keeping its text and the turn', async () => {
    const { service, synthesize } = makeService({
      transcribeAndTranslate: bothTranslated(),
      refusalFor: ({ spoken }) =>
        spoken === 'zh' ? 'This server cannot speak zh right now' : null,
    });
    const socket = new FakeSocket();

    await startAndEnd(service, socket);

    expect(socket.ofType('server.error')).toHaveLength(0);
    // One voiced language, still tagged: the start asked for several, so its
    // client routes audio by language and an untagged frame would be dropped.
    expect(audioLangs(socket)).toEqual(Array<string>(5).fill('en'));
    expect(synthesize).toHaveBeenCalledTimes(1);
    const [final] = socket.ofType('server.transcript.final');
    expect(final!.segment.translations).toEqual({ en: 'hello', zh: '你好' });
  });

  it('ignores extras on a two-way start', async () => {
    const plans: TurnLanguagePlan[] = [];
    const { service } = makeService({
      transcribeAndTranslate: vi.fn(
        (_input: TranslateTurnInput, plan: TurnLanguagePlan) => {
          plans.push(plan);
          return Promise.resolve({
            sourceText: 'xin chào',
            translations: { en: 'hello' },
          });
        },
      ),
    });
    const socket = new FakeSocket();

    // No engine can identify here, so two-way runs as its declared pair.
    await startAndEnd(service, socket, { ...multiTarget, twoWay: true });

    expect(plans[0]?.targets).toEqual(['en']);
    expect(plans[0]?.voiced).toEqual(['en']);
  });

  it('logs the extras a turn asked for with who asked', async () => {
    const log = vi.spyOn(Logger.prototype, 'log');
    try {
      const { service } = makeService({
        transcribeAndTranslate: bothTranslated(),
      });
      const socket = new FakeSocket();

      await startAndEnd(service, socket, multiTarget, 'user-1');

      const lines = log.mock.calls
        .map(([message]) => String(message))
        .filter((message) => message.includes('alsoTranslateInto='));
      expect(lines).toHaveLength(1);
      expect(lines[0]).toContain('user=user-1');
      expect(lines[0]).toContain('alsoTranslateInto=zh');
      expect(lines[0]).toContain('voiced=en,zh');
    } finally {
      log.mockRestore();
    }
  });
});

describe('the per-account turn ceiling', () => {
  const options: SessionOptions = {
    languagePair: { source: 'vi', target: 'en' },
    voiceGender: 'female',
  };

  it('refuses an account holding three turns on one socket a fourth on another', () => {
    const { service } = makeService();
    const tab = new FakeSocket();
    const meeting = new FakeSocket();
    for (let i = 0; i < 3; i += 1)
      service.start(meeting, options, undefined, 'alice');
    expect(meeting.ofType('server.session.ready')).toHaveLength(3);

    service.start(tab, options, 'turn-1', 'alice');

    expect(tab.ofType('server.session.ready')).toHaveLength(0);
    expect(tab.ofType('server.error')).toEqual([
      expect.objectContaining({
        code: 'too_many_turns',
        message: 'Your account may hold 3 turns at once',
        turnId: 'turn-1',
      }),
    ]);
  });

  it('admits another account, and a start with no user, on the same socket', () => {
    const { service } = makeService();
    const meeting = new FakeSocket();
    const tab = new FakeSocket();
    for (let i = 0; i < 3; i += 1)
      service.start(meeting, options, undefined, 'alice');

    service.start(tab, options, undefined, 'bob');
    service.start(tab, options);

    expect(tab.ofType('server.error')).toHaveLength(0);
    expect(tab.ofType('server.session.ready')).toHaveLength(2);
  });

  it('frees the account slot when one of its turns ends', async () => {
    const { service } = makeService();
    const meeting = new FakeSocket();
    const tab = new FakeSocket();
    for (let i = 0; i < 3; i += 1)
      service.start(meeting, options, undefined, 'alice');
    const first = meeting.ofType('server.session.ready')[0]!.sessionId;
    service.pushFrame(meeting, frame({ sessionId: first }));
    await service.end(meeting, first);

    service.start(tab, options, undefined, 'alice');

    expect(tab.ofType('server.session.ready')).toHaveLength(1);
  });
});

describe('the meeting turn ceiling', () => {
  const plain: SessionOptions = {
    languagePair: { source: 'vi', target: 'en' },
    voiceGender: 'female',
  };
  const leg: SessionOptions = { ...plain, meeting: true };

  /** Two meeting speakers, each a separate account, at their full depth of three. */
  function busyMeeting(service: ReturnType<typeof makeService>['service']) {
    const alice = new FakeSocket();
    const bob = new FakeSocket();
    for (let i = 0; i < 3; i += 1) {
      service.start(alice, leg, undefined, 'alice');
      service.start(bob, leg, undefined, 'bob');
    }
    return { alice, bob };
  }

  it('holds meeting legs to four turns between them', () => {
    const { service } = makeService();
    const { alice, bob } = busyMeeting(service);

    const admitted =
      alice.ofType('server.session.ready').length +
      bob.ofType('server.session.ready').length;
    expect(admitted).toBe(4);
    expect([
      ...alice.ofType('server.error'),
      ...bob.ofType('server.error'),
    ]).toEqual([
      expect.objectContaining({
        code: 'too_many_turns',
        message: 'Meetings are at translation capacity; try again in a moment',
      }),
      expect.objectContaining({ code: 'too_many_turns' }),
    ]);
  });

  it('leaves the rest of the shared ceiling to /translate', () => {
    const { service } = makeService();
    busyMeeting(service);
    const tab = new FakeSocket();

    service.start(tab, plain, undefined, 'carol');
    service.start(tab, plain, undefined, 'carol');

    expect(tab.ofType('server.session.ready')).toHaveLength(2);
    expect(tab.ofType('server.error')).toHaveLength(0);
  });

  it('pools a leg that does not say it is one with ordinary turns', () => {
    const { service } = makeService();
    const socket = new FakeSocket();
    for (let i = 0; i < 3; i += 1) {
      service.start(socket, plain, undefined, 'alice');
    }
    const other = new FakeSocket();
    for (let i = 0; i < 3; i += 1) {
      service.start(other, plain, undefined, 'bob');
    }

    expect(
      socket.ofType('server.session.ready').length +
        other.ofType('server.session.ready').length,
    ).toBe(6);
  });

  it('frees a meeting slot when a leg turn ends', async () => {
    const { service } = makeService();
    const { alice } = busyMeeting(service);
    const first = alice.ofType('server.session.ready')[0]!.sessionId;
    service.pushFrame(alice, frame({ sessionId: first }));
    await service.end(alice, first);
    const late = new FakeSocket();

    service.start(late, leg, undefined, 'dave');

    expect(late.ofType('server.session.ready')).toHaveLength(1);
  });
});

describe('credit metering hooks', () => {
  /** Seconds of 16-bit mono audio a frame's payload holds at the turn's rate. */
  const SECONDS_PER_FRAME =
    Math.round(SAMPLE_RATE * 2 * 0.32) / (SAMPLE_RATE * 2);

  it('reports what each turn it opened adds beyond the first language', () => {
    const { service } = makeService();
    const socket = new FakeSocket();
    expect(
      service.start(
        socket,
        {
          languagePair: { source: 'vi', target: 'en' },
          voiceGender: 'female',
          alsoTranslateInto: ['zh'],
        },
        't1',
      ),
    ).toEqual({ sessionId: expect.any(String), extraTargets: 1 });
    // Extras ride on a declared one-way turn only.
    expect(
      service.start(
        socket,
        {
          languagePair: { source: 'vi', target: 'en' },
          voiceGender: 'female',
          twoWay: true,
          alsoTranslateInto: ['zh'],
        },
        't2',
      ),
    ).toEqual({ sessionId: expect.any(String), extraTargets: 0 });
  });

  it('returns undefined for a start it refused', () => {
    const { service } = makeService({ languageRefusal: 'not served' });
    expect(
      service.start(
        new FakeSocket(),
        { languagePair: { source: 'vi', target: 'en' }, voiceGender: 'female' },
        't1',
      ),
    ).toBeUndefined();
  });

  it('returns the seconds an accepted frame added', () => {
    const { service } = makeService();
    const socket = new FakeSocket();
    const sessionId = open(service, socket);
    expect(service.pushFrame(socket, frame({ sessionId }))).toBeCloseTo(
      SECONDS_PER_FRAME,
      6,
    );
  });

  it('returns 0 for every kind of refused frame', () => {
    const { service } = makeService();
    const socket = new FakeSocket();
    // No turn open at all, then a turn this socket does not hold.
    expect(service.pushFrame(socket, frame({ sessionId: 'none' }))).toBe(0);
    const sessionId = open(service, socket);
    expect(service.pushFrame(socket, frame({ sessionId: 'other' }))).toBe(0);
    // Not pcm16.
    expect(
      service.pushFrame(socket, frame({ sessionId, encoding: 'opus' })),
    ).toBe(0);
    service.pushFrame(socket, frame({ sessionId, sequence: 1 }));
    // A sequence that did not advance, and a sample rate that changed.
    expect(service.pushFrame(socket, frame({ sessionId, sequence: 1 }))).toBe(
      0,
    );
    expect(
      service.pushFrame(
        socket,
        frame({ sessionId, sequence: 2, sampleRate: 48000 }),
      ),
    ).toBe(0);
    // Over the length cap: refused, and the turn closes.
    expect(
      service.pushFrame(
        socket,
        frame({
          sessionId,
          sequence: 3,
          payload: Buffer.alloc(MAX_SAMPLE_RATE * 2 * 60 + 2).toString(
            'base64',
          ),
        }),
      ),
    ).toBe(0);
  });

  it('returns 0 for a frame that reaches a turn already being translated', async () => {
    const { service } = makeService();
    const socket = new FakeSocket();
    const sessionId = open(service, socket);
    service.pushFrame(socket, frame({ sessionId, sequence: 0 }));
    const ending = service.end(socket, sessionId);
    expect(service.pushFrame(socket, frame({ sessionId, sequence: 1 }))).toBe(
      0,
    );
    await ending;
  });

  it('settles a turn when it closes and every open turn when the socket drops', async () => {
    const turnEnded = vi.spyOn(TranslationMeter.prototype, 'turnEnded');
    try {
      const { service } = makeService();
      const socket = new FakeSocket();
      const first = open(service, socket);
      service.pushFrame(socket, frame({ sessionId: first }));
      await service.end(socket, first);
      expect(turnEnded).toHaveBeenCalledWith(first);

      const second = open(service, socket, 't2');
      const third = open(service, socket, 't3');
      service.disconnect(socket);
      expect(turnEnded).toHaveBeenCalledWith(second);
      expect(turnEnded).toHaveBeenCalledWith(third);
    } finally {
      turnEnded.mockRestore();
    }
  });

  it('ends every listening turn through end() with the credit reason', async () => {
    const { service, transcribeAndTranslate } = makeService();
    const socket = new FakeSocket();
    const a = open(service, socket, 'a');
    const b = open(service, socket, 'b');
    service.pushFrame(socket, frame({ sessionId: a }));
    service.pushFrame(socket, frame({ sessionId: b }));
    const scoped: string[] = [];

    service.endAllForCredits(socket, 'credits_exhausted', (id, work) => {
      scoped.push(id);
      return work();
    });
    for (let i = 0; i < 20; i += 1) await settleMicrotasks();

    expect(scoped.sort()).toEqual([a, b].sort());
    // What was said is still translated, not dropped.
    expect(transcribeAndTranslate).toHaveBeenCalledTimes(2);
    expect(socket.ofType('server.session.ended').map((e) => e.reason)).toEqual([
      'credits_exhausted',
      'credits_exhausted',
    ]);
    // Later frames for those turns are refused, so they are never billed.
    expect(
      service.pushFrame(socket, frame({ sessionId: a, sequence: 9 })),
    ).toBe(0);
  });

  it('leaves a turn that is already translating to finish on its own', async () => {
    const { service, transcribeAndTranslate } = makeService();
    const socket = new FakeSocket();
    const a = open(service, socket);
    service.pushFrame(socket, frame({ sessionId: a }));
    const ending = service.end(socket, a);
    service.endAllForCredits(socket, 'credits_exhausted');
    await ending;
    expect(transcribeAndTranslate).toHaveBeenCalledTimes(1);
    expect(socket.ofType('server.error')).toHaveLength(0);
  });
});
