import { describe, expect, it, vi } from 'vitest';
import type {
  AudioFrame,
  LanguageCode,
  ServerEvent,
  SessionOptions,
} from '@chatofy/types';
import {
  TranslationSessionService,
  type StreamSocket,
} from './translation-session.service';
import {
  EmptyTranscriptException,
  NoSpeechDetectedException,
  type PipelineTranslatorService,
  type TranslateTurnInput,
  type TranscribedAudio,
} from './pipeline-translator.service';
import { MISMATCH_MAX_CHECKS } from '../session/language-mismatch-watch';
import type { TurnMetricsRecorder } from './turn-metrics.recorder';
import { encodePcm16Wav } from '../audio/wav-codec';
import type { SpeechLanguageSupport } from '../providers/speech-language-support';
import { DeclaredLanguageIdentifier } from '../session/language-identifier';
import { MISMATCH_MIN_SPEECH_MS } from '../session/language-mismatch-watch';
import { TranslationMeter } from '../../metering/translation-meter';
import { InMemoryCreditLedger } from '../../../../../test/utils/in-memory-credit-ledger';

/**
 * The "other side speaks the other language" hint, end to end through the
 * session service: which starts are watched, what reaches the client, and that
 * the turn itself is translated exactly as it would be without it.
 */

const SAMPLE_RATE = 16000;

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
}

const frame = (sessionId: string, seconds: number): AudioFrame => ({
  sessionId,
  encoding: 'pcm16',
  sampleRate: SAMPLE_RATE,
  sequence: 0,
  timestamp: 0,
  payload: Buffer.alloc(Math.round(SAMPLE_RATE * 2 * seconds)).toString(
    'base64',
  ),
});

const ttsWav = (): Uint8Array =>
  new Uint8Array(
    encodePcm16Wav({
      samples: Buffer.alloc(2400 * 2),
      sampleRate: 24000,
      channels: 1,
    }),
  );

type TranscribeInput = TranslateTurnInput & { language: LanguageCode };
type IdentifyInput = Parameters<
  PipelineTranslatorService['identifyLanguage']
>[0];

/**
 * How the declared recognizer answers a turn: decoded text, an empty decode of
 * audio Silero heard speech in (`empty`), or the sidecar's speech gate refusing
 * it (`gated`).
 */
type Decode = 'text' | 'empty' | 'gated';

function makeService({
  identified = { language: 'vi', confidence: 0.97, speechMs: 3_000 },
  identifiable = ['vi', 'en'],
  identifyGate,
  identifyServed = true,
  decode = 'text',
}: {
  /** What every mismatch recognition hears, or what the n-th one does. */
  identified?:
    TranscribedAudio['heard'] | ((call: number) => TranscribedAudio['heard']);
  identifiable?: readonly LanguageCode[] | null;
  /** Held until this settles, to model a slow sidecar. */
  identifyGate?: Promise<void>;
  /** False models a sidecar from before identify-only. */
  identifyServed?: boolean;
  /** How every turn decodes, or how the n-th one does. */
  decode?: Decode | ((turn: number) => Decode);
} = {}) {
  const finals: TranslateTurnInput[] = [];
  /** Every mismatch identification, by whichever route it took. */
  const lidCalls: (IdentifyInput | TranscribeInput)[] = [];
  /** The identify-only calls, answered or not. */
  const identifyCalls: IdentifyInput[] = [];
  /** The whole recognitions the hint fell back to. */
  const fallbackCalls: TranscribeInput[] = [];
  const heardOn = (call: number) =>
    typeof identified === 'function' ? identified(call) : identified;
  const pipeline = {
    identifyLanguage: vi.fn(async (input: IdentifyInput) => {
      identifyCalls.push(input);
      if (!identifyServed) return { served: false };
      const call = lidCalls.push(input) - 1;
      await identifyGate;
      return { served: true, heard: heardOn(call) ?? null };
    }),
    transcribeAndTranslate: vi.fn((input: TranslateTurnInput) => {
      const turn = finals.push(input) - 1;
      const decoded = typeof decode === 'function' ? decode(turn) : decode;
      if (decoded === 'empty')
        return Promise.reject(new EmptyTranscriptException());
      if (decoded === 'gated')
        return Promise.reject(new NoSpeechDetectedException());
      return Promise.resolve({
        sourceText: 'hello there',
        translations: { vi: 'xin chào' },
      });
    }),
    transcribe: vi.fn(async (input: TranscribeInput) => {
      // The live preview reads too, with candidates on an identifying turn;
      // only the hint's recognition asks for the hint's speech floor.
      if (
        (input.candidates?.length ?? 0) < 2 ||
        input.minSpeechMs !== MISMATCH_MIN_SPEECH_MS
      ) {
        return { text: '' };
      }
      fallbackCalls.push(input);
      const call = lidCalls.push(input) - 1;
      await identifyGate;
      return { text: 'xin chào', heard: heardOn(call) };
    }),
    translate: vi.fn().mockResolvedValue(''),
    translateAll: vi.fn().mockResolvedValue({ vi: 'xin chào' }),
    retryAdopted: vi.fn(
      async (translated: { translations: Record<string, string> }) =>
        translated.translations,
    ),
    restoreDisplay: vi.fn().mockResolvedValue(undefined),
    canRespellLoanwords: vi.fn(() => false),
    makeTranslationPolisher: () => null,
    respellLoanwords: vi.fn().mockResolvedValue({}),
    synthesize: vi
      .fn()
      .mockResolvedValue({ bytes: ttsWav(), mimeType: 'audio/wav' }),
    synthesizeStream: vi.fn().mockResolvedValue(null),
    embedSpeaker: vi.fn().mockResolvedValue(null),
  } as unknown as PipelineTranslatorService;

  const metrics = {
    record: () => {},
    recordClient: () => {},
  } as unknown as TurnMetricsRecorder;

  const languageSupport = {
    refusal: () => null,
    identifiable: () => identifiable,
    refreshNow: () => Promise.resolve(),
  } as unknown as SpeechLanguageSupport;

  return {
    service: new TranslationSessionService(
      pipeline,
      metrics,
      languageSupport,
      new DeclaredLanguageIdentifier(),
      new TranslationMeter(new InMemoryCreditLedger()),
    ),
    finals,
    lidCalls,
    identifyCalls,
    fallbackCalls,
  };
}

const HINTED: SessionOptions = {
  languagePair: { source: 'en', target: 'vi' },
  voiceGender: 'female',
  languageMismatchHint: true,
};

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

async function runTurn(
  service: TranslationSessionService,
  socket: FakeSocket,
  options: SessionOptions = HINTED,
  seconds = 3,
): Promise<void> {
  service.start(socket, options);
  const sessionId = socket.ofType('server.session.ready').at(-1)!.sessionId;
  service.pushFrame(socket, frame(sessionId, seconds));
  await service.end(socket, sessionId);
  await flush();
}

async function runTurns(
  service: TranslationSessionService,
  socket: FakeSocket,
  count: number,
  options: SessionOptions = HINTED,
  seconds = 3,
): Promise<void> {
  for (let i = 0; i < count; i += 1)
    await runTurn(service, socket, options, seconds);
}

describe('the language mismatch hint', () => {
  it('sends one hint after three long turns confidently in the target', async () => {
    const { service, lidCalls, fallbackCalls } = makeService();
    const socket = new FakeSocket();
    await runTurns(service, socket, 2);
    expect(socket.ofType('server.language.mismatch')).toHaveLength(0);
    await runTurns(service, socket, 4);

    expect(socket.ofType('server.language.mismatch')).toEqual([
      {
        type: 'server.language.mismatch',
        detected: 'vi',
        languagePair: { source: 'en', target: 'vi' },
      },
    ]);
    // Nothing more is identified once the hint is out.
    expect(lidCalls).toHaveLength(3);
    // Identify-only: no recognition of the turn's words is asked for.
    expect(lidCalls[0]).toMatchObject({
      mimeType: 'audio/wav',
      candidates: ['en', 'vi'],
      minSpeechMs: MISMATCH_MIN_SPEECH_MS,
    });
    expect(fallbackCalls).toHaveLength(0);
  });

  it('falls back to a whole recognition on a sidecar without identify-only', async () => {
    const { service, identifyCalls, fallbackCalls } = makeService({
      identifyServed: false,
    });
    const socket = new FakeSocket();
    await runTurns(service, socket, 4);

    expect(socket.ofType('server.language.mismatch')).toHaveLength(1);
    expect(identifyCalls).toHaveLength(3);
    expect(fallbackCalls).toHaveLength(3);
    expect(fallbackCalls[0]).toMatchObject({
      language: 'en',
      candidates: ['en', 'vi'],
      minSpeechMs: MISMATCH_MIN_SPEECH_MS,
    });
  });

  it('counts a clip identify-only held under the floor as no evidence', async () => {
    const { service, lidCalls, fallbackCalls } = makeService({
      identified: (call) =>
        call === 1
          ? undefined
          : { language: 'vi', confidence: 0.97, speechMs: 3_000 },
    });
    const socket = new FakeSocket();
    await runTurns(service, socket, 3);
    // The unanswered turn neither extended nor broke the run.
    expect(socket.ofType('server.language.mismatch')).toHaveLength(0);
    await runTurn(service, socket);
    expect(socket.ofType('server.language.mismatch')).toHaveLength(1);
    expect(lidCalls).toHaveLength(4);
    expect(fallbackCalls).toHaveLength(0);
  });

  it('a turn heard in the source in between resets the run', async () => {
    const heard = [
      'vi',
      'vi',
      'en',
      'vi',
      'vi',
    ] as const satisfies readonly LanguageCode[];
    const { service } = makeService({
      identified: (call) => ({
        language: heard[call] ?? 'vi',
        confidence: 0.97,
        speechMs: 3_000,
      }),
    });
    const socket = new FakeSocket();
    await runTurns(service, socket, 5);
    expect(socket.ofType('server.language.mismatch')).toHaveLength(0);
    await runTurn(service, socket);
    expect(socket.ofType('server.language.mismatch')).toHaveLength(1);
  });

  it('never identifies short turns', async () => {
    const { service, lidCalls } = makeService();
    const socket = new FakeSocket();
    await runTurns(service, socket, 4, HINTED, 1.5);
    expect(lidCalls).toHaveLength(0);
    expect(socket.ofType('server.language.mismatch')).toHaveLength(0);
  });

  it('ignores turns the identifier measured under the floor', async () => {
    const { service, lidCalls } = makeService({
      identified: { language: 'vi', confidence: 0.99, speechMs: 1_200 },
    });
    const socket = new FakeSocket();
    await runTurns(service, socket, 4);
    expect(lidCalls).toHaveLength(4);
    expect(socket.ofType('server.language.mismatch')).toHaveLength(0);
  });

  it.each<[string, SessionOptions]>([
    ['the flag is off', { ...HINTED, languageMismatchHint: undefined }],
    [
      'the pair has a Chinese side',
      { ...HINTED, languagePair: { source: 'en', target: 'zh' } },
    ],
    [
      'the source is auto-detected',
      { ...HINTED, languagePair: { source: 'detect', target: 'vi' } },
    ],
    ['the session is two-way', { ...HINTED, twoWay: true }],
  ])('identifies nothing and sends nothing when %s', async (_, options) => {
    const { service, lidCalls } = makeService();
    const socket = new FakeSocket();
    await runTurns(service, socket, 4, options);
    expect(lidCalls).toHaveLength(0);
    expect(socket.ofType('server.language.mismatch')).toHaveLength(0);
  });

  it('identifies nothing while the engine cannot identify', async () => {
    const { service, lidCalls } = makeService({ identifiable: null });
    const socket = new FakeSocket();
    await runTurns(service, socket, 4);
    expect(lidCalls).toHaveLength(0);
  });

  it('leaves the turn translated exactly as it is without the flag', async () => {
    const watched = makeService();
    const plain = makeService();
    const a = new FakeSocket();
    const b = new FakeSocket();
    await runTurns(watched.service, a, 3);
    await runTurns(plain.service, b, 3, {
      ...HINTED,
      languageMismatchHint: undefined,
    });

    const strip = (input: TranslateTurnInput) => {
      // Everything but the callbacks, the audio bytes and the turn's own id.
      const {
        audio: _audio,
        onStage: _s,
        onCorrectionsLate: _l,
        onIdentifyUnavailable: _u,
        scriptRetry,
        ...rest
      } = input;
      return { ...rest, scriptRetry: scriptRetry !== undefined };
    };
    expect(watched.finals.map(strip)).toEqual(plain.finals.map(strip));
    expect(
      watched.finals.every((input) => input.candidates === undefined),
    ).toBe(true);
    const finalsOf = (socket: FakeSocket) =>
      socket.ofType('server.transcript.final').map((e) => e.segment.sourceText);
    expect(finalsOf(a)).toEqual(finalsOf(b));
  });

  it('never holds the turn: a slow identification finishes after it', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const { service, lidCalls } = makeService({ identifyGate: gate });
    const socket = new FakeSocket();
    await runTurn(service, socket);

    expect(lidCalls).toHaveLength(1);
    expect(socket.ofType('server.session.ended')).toHaveLength(1);
    expect(socket.ofType('server.transcript.final')).toHaveLength(1);
    release();
    await flush();
  });
});

describe('the language mismatch hint on turns that decoded to nothing', () => {
  /** What the client was told about each turn, without the hint itself. */
  const outcomes = (socket: FakeSocket) =>
    socket.events
      .filter((e) => e.type !== 'server.language.mismatch')
      .map((e) => {
        if (e.type === 'server.error') return [e.type, e.code, e.detail];
        if (e.type === 'server.session.ended') return [e.type, e.reason];
        return [e.type];
      });

  it('sends the hint after three empty decodes heard confidently in the target', async () => {
    const { service, lidCalls } = makeService({ decode: 'empty' });
    const socket = new FakeSocket();
    await runTurns(service, socket, 2);
    expect(socket.ofType('server.language.mismatch')).toHaveLength(0);
    await runTurns(service, socket, 2);

    expect(socket.ofType('server.language.mismatch')).toEqual([
      {
        type: 'server.language.mismatch',
        detected: 'vi',
        languagePair: { source: 'en', target: 'vi' },
      },
    ]);
    expect(lidCalls).toHaveLength(3);
    expect(lidCalls[0]).toMatchObject({
      candidates: ['en', 'vi'],
      minSpeechMs: MISMATCH_MIN_SPEECH_MS,
    });
  });

  it('tells the client exactly what it is told without the hint', async () => {
    const watched = makeService({ decode: 'empty' });
    const plain = makeService({ decode: 'empty' });
    const a = new FakeSocket();
    const b = new FakeSocket();
    await runTurns(watched.service, a, 3);
    await runTurns(plain.service, b, 3, {
      ...HINTED,
      languageMismatchHint: undefined,
    });

    expect(a.ofType('server.language.mismatch')).toHaveLength(1);
    expect(plain.lidCalls).toHaveLength(0);
    expect(outcomes(a)).toEqual(outcomes(b));
    expect(a.ofType('server.error').map((e) => e.detail)).toEqual([
      'no_speech',
      'no_speech',
      'no_speech',
    ]);
  });

  it('counts empty and decoded turns towards the same run', async () => {
    const { service, lidCalls } = makeService({
      decode: (turn) => (turn % 2 === 0 ? 'empty' : 'text'),
    });
    const socket = new FakeSocket();
    await runTurns(service, socket, 3);
    expect(lidCalls).toHaveLength(3);
    expect(socket.ofType('server.language.mismatch')).toHaveLength(1);
  });

  it('an empty decode heard in the source resets the run', async () => {
    const heard = ['vi', 'vi', 'en', 'vi', 'vi'] as const;
    const { service } = makeService({
      decode: 'empty',
      identified: (call) => ({
        language: heard[call] ?? 'vi',
        confidence: 0.97,
        speechMs: 3_000,
      }),
    });
    const socket = new FakeSocket();
    await runTurns(service, socket, 5);
    expect(socket.ofType('server.language.mismatch')).toHaveLength(0);
    await runTurn(service, socket);
    expect(socket.ofType('server.language.mismatch')).toHaveLength(1);
  });

  it('never identifies a short empty decode', async () => {
    const { service, lidCalls } = makeService({ decode: 'empty' });
    const socket = new FakeSocket();
    await runTurns(service, socket, 4, HINTED, 1.5);
    expect(lidCalls).toHaveLength(0);
    expect(socket.ofType('server.error')).toHaveLength(4);
  });

  it('never identifies a turn the speech gate refused, and still ends it quietly', async () => {
    const { service, lidCalls } = makeService({ decode: 'gated' });
    const socket = new FakeSocket();
    await runTurns(service, socket, 4);
    expect(lidCalls).toHaveLength(0);
    expect(socket.ofType('server.error')).toHaveLength(0);
    expect(socket.ofType('server.session.ended').map((e) => e.reason)).toEqual([
      'no_speech',
      'no_speech',
      'no_speech',
      'no_speech',
    ]);
  });

  it('stops after the check cap like any other turn', async () => {
    const { service, lidCalls } = makeService({
      decode: 'empty',
      identified: { language: 'en', confidence: 0.97, speechMs: 3_000 },
    });
    const socket = new FakeSocket();
    await runTurns(service, socket, MISMATCH_MAX_CHECKS + 3);
    expect(lidCalls).toHaveLength(MISMATCH_MAX_CHECKS);
  });

  it('holds one check at a time and never holds the turn', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const { service, lidCalls } = makeService({
      decode: 'empty',
      identifyGate: gate,
    });
    const socket = new FakeSocket();
    await runTurns(service, socket, 2);

    // The second turn found the slot taken and was not checked, and both
    // turns were answered while the first check was still running.
    expect(lidCalls).toHaveLength(1);
    expect(socket.ofType('server.session.ended')).toHaveLength(2);
    expect(socket.ofType('server.error')).toHaveLength(2);
    release();
    await flush();
  });
});
