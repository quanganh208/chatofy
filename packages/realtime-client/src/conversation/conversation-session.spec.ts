import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ServerEvent, SessionOptions, TranscriptSegment } from '@chatofy/types';
import { ConversationSession, type ConversationRuntimeOptions } from './conversation-session.js';
import type { ConversationStatus } from './conversation-status.js';
import { RealtimeClientError, type RealtimeErrorCause } from '../realtime-error.js';
import {
  FakeAudioContext,
  FakeMediaStream,
  FakeTranslateSocket,
  FakeWorkletNode,
} from './fake-audio-context.js';
import { pcm16ToBase64 } from '../audio/pcm-resampler.js';
import type { PlaybackSink } from '../audio/ordered-playback.js';
import type { TranslateSocket, TranslateSocketHandlers } from '../transport/translate-socket.js';

/**
 * The worklet posts 1024 samples at the context's rate. At 48 kHz that
 * downsamples 3:1 to ~341 samples, i.e. ~21ms of speech per block — so the
 * gate's 120ms confirmation needs six of them and its 500ms hangover needs
 * twenty-four. The counts below are comfortably past both.
 */
/** Settings every test starts with; the voice is beside the point for most. */
const startOptions: SessionOptions = {
  languagePair: { source: 'vi', target: 'en' },
  voiceGender: 'female',
};

const BLOCKS_TO_CONFIRM_SPEECH = 8;
const BLOCKS_TO_CLOSE_TURN = 30;

/**
 * Every frame carries a unique marker in sample 0.
 *
 * Without it, blocks are byte-identical and a test can count how many were sent
 * but never notice one arriving twice — which is the exact defect the pending
 * flush has to avoid. The value is four orders under the speech amplitude, so
 * marking cannot turn silence into speech.
 */
let nextTag = 0;
const speechFrame = (): Float32Array => {
  const block = Float32Array.from({ length: 1024 }, (_, i) => Math.sin(i / 3) * 0.25);
  block[0] = ++nextTag * 1e-4;
  return block;
};
const silenceFrame = (): Float32Array => {
  const block = new Float32Array(1024);
  block[0] = ++nextTag * 1e-4;
  return block;
};

const audioFrameEvent = (sessionId = 's1'): ServerEvent => ({
  type: 'server.audio.frame',
  frame: {
    sessionId,
    encoding: 'pcm16',
    sampleRate: 24000,
    sequence: 0,
    timestamp: 0,
    payload: pcm16ToBase64(new Int16Array(160)),
  },
});

const readyEvent = (sessionId: string): ServerEvent => ({
  type: 'server.session.ready',
  sessionId,
});

const endedEvent = (sessionId = 's1'): ServerEvent => ({
  type: 'server.session.ended',
  reason: 'completed',
  sessionId,
});

/**
 * A playback sink that records instead of sounding.
 *
 * Stands in for one that ships samples to another context — the extension's
 * outbound leg hands them to the meeting page. `drain` is exposed because
 * with a remote sink the moment a turn stops sounding is reported back rather
 * than observed on a local clock, and that report has to reach the ordering
 * layer or the next turn never plays.
 */
class RecordingSink implements PlaybackSink {
  readonly enqueued: { turnKey: string; samples: number; sampleRate: number; lang?: string }[] = [];
  readonly stopped: string[] = [];
  private readonly sounding = new Set<string>();

  constructor(private readonly onTurnDrained: (turnKey: string) => void) {}

  enqueue(turnKey: string, samples: Int16Array, sampleRate: number, lang?: string): void {
    this.enqueued.push({
      turnKey,
      samples: samples.length,
      sampleRate,
      ...(lang === undefined ? {} : { lang }),
    });
    this.sounding.add(turnKey);
  }

  isPlayingTurn(turnKey: string): boolean {
    return this.sounding.has(turnKey);
  }

  get isPlaying(): boolean {
    return this.sounding.size > 0;
  }

  stop(): void {
    this.sounding.clear();
  }

  stopTurn(turnKey: string): void {
    this.stopped.push(turnKey);
    this.sounding.delete(turnKey);
  }

  /** Report a turn finished, the way a remote sink would. */
  drain(turnKey: string): void {
    this.sounding.delete(turnKey);
    this.onTurnDrained(turnKey);
  }

  /** The one turn key this sink has seen, for a test that never learns it. */
  get onlyTurnKey(): string {
    return this.enqueued[0]!.turnKey;
  }
}

interface HarnessOptions {
  openMicrophone?: () => Promise<FakeMediaStream>;
  createSocket?: (handlers: TranslateSocketHandlers) => FakeTranslateSocket;
  addModule?: (url: string) => Promise<void>;
  /** Collects the sink the session was given, when one is injected. */
  sink?: (sink: RecordingSink) => void;
  /** Static settings for the run. */
  runtime?: ConversationRuntimeOptions;
  /** The getter itself, for tests about when it is read. Wins over `runtime`. */
  runtimeOptions?: () => ConversationRuntimeOptions;
}

function harness(options: HarnessOptions = {}) {
  const context = new FakeAudioContext();
  const stream = new FakeMediaStream();
  const node = new FakeWorkletNode();
  const sockets: FakeTranslateSocket[] = [];
  const connections: ({ resumeKey: string } | undefined)[] = [];
  const statuses: ConversationStatus[] = [];
  const errors: (string | null)[] = [];
  // Beside `errors`, one entry per call: the code each message came with.
  const causes: (RealtimeErrorCause | undefined)[] = [];

  if (options.addModule) {
    context.audioWorklet.addModule = options.addModule;
  }

  const listeners = {
    onStatus: (status: ConversationStatus) => statuses.push(status),
    onLevel: vi.fn(),
    onMuted: vi.fn(),
    onError: vi.fn((message: string | null, cause?: RealtimeErrorCause) => {
      errors.push(message);
      causes.push(cause);
    }),
    onEchoHeard: vi.fn(),
    onServerEvent: vi.fn(),
    onReset: vi.fn(),
    onStopped: vi.fn(),
    onDrained: vi.fn<() => Promise<void> | void>(),
    onTurnCaptured: vi.fn(),
    onTurnAbandoned: vi.fn(),
    onPauses: vi.fn(),
    onLog: vi.fn(),
    onLanguageMode: vi.fn(),
  };

  const openMicrophone = options.openMicrophone ?? (() => Promise.resolve(stream));

  const session = new ConversationSession(
    {
      openMicrophone: openMicrophone as unknown as () => Promise<MediaStream>,
      createAudioContext: () => context as unknown as AudioContext,
      createWorkletNode: () => node as unknown as AudioWorkletNode,
      createSocket: (handlers: TranslateSocketHandlers, connection?: { resumeKey: string }) => {
        const socket = options.createSocket?.(handlers) ?? new FakeTranslateSocket(handlers);
        sockets.push(socket);
        connections.push(connection);
        return socket as unknown as TranslateSocket;
      },
      createPlaybackSink: options.sink
        ? (_context, onTurnDrained) => {
            const sink = new RecordingSink(onTurnDrained);
            options.sink!(sink);
            return sink;
          }
        : undefined,
      workletUrl: '/worklets/mic-capture-processor.js',
    },
    listeners,
    options.runtimeOptions ?? (() => options.runtime ?? {}),
  );

  const talk = (blocks = BLOCKS_TO_CONFIRM_SPEECH) => {
    for (let i = 0; i < blocks; i += 1) node.deliver(speechFrame());
  };
  const hush = (blocks = BLOCKS_TO_CLOSE_TURN) => {
    for (let i = 0; i < blocks; i += 1) node.deliver(silenceFrame());
  };

  return {
    session,
    context,
    stream,
    node,
    listeners,
    statuses,
    errors,
    causes,
    talk,
    hush,
    socket: () => sockets[sockets.length - 1]!,
    sockets,
    connections,
  };
}

afterEach(() => {
  vi.useRealTimers();
});

/** Let the playback queue's 60ms drain check fire. */
async function drainPlayback(context: FakeAudioContext): Promise<void> {
  vi.useFakeTimers();
  context.flushEnded();
  await vi.advanceTimersByTimeAsync(60);
  vi.useRealTimers();
}

/**
 * Let a fixed number of already-settled promises resolve.
 *
 * Used to run `session.start()` up to the point where it is blocked on a
 * socket connect the test is holding open, without pinning the exact number
 * of internal `await`s: bounded rather than a `while` loop on a condition,
 * so a test that gets the count wrong fails on its own assertions instead of
 * hanging the run.
 */
async function flushMicrotasks(times = 10): Promise<void> {
  for (let i = 0; i < times; i += 1) await Promise.resolve();
}

/**
 * Drive one real turn to the point where its audio is playing.
 *
 * Every event on this path is now routed to a specific turn, so a test that emits
 * `server.audio.frame` without a turn open is asserting against a turn the session
 * correctly refuses to invent. Opening the turn the way capture does is what makes
 * these assertions mean anything.
 */
function openTurnAndPlay(h: ReturnType<typeof harness>, sessionId = 's1'): void {
  h.talk();
  h.hush(); // closes the turn client-side, as the gate would
  h.socket().emit(readyEvent(sessionId));
  h.socket().emit(audioFrameEvent(sessionId));
}

describe('ConversationSession', () => {
  describe('re-arming the microphone', () => {
    // Releasing on either condition alone reopens the microphone into our own
    // loudspeaker, and two people sharing one phone get a loop where the app
    // translates itself forever.
    it('stays shut when the turn ended but audio is still playing', async () => {
      const h = harness();
      await h.session.start(startOptions);
      openTurnAndPlay(h);
      h.statuses.length = 0;

      h.socket().emit(endedEvent());

      expect(h.statuses).not.toContain('listening');
    });

    it('stays shut when audio drained but the server has not ended the turn', async () => {
      const h = harness();
      await h.session.start(startOptions);
      openTurnAndPlay(h);
      h.statuses.length = 0;

      await drainPlayback(h.context);

      expect(h.statuses).not.toContain('listening');
    });

    it('re-arms when the turn ends first and audio drains after', async () => {
      const h = harness();
      await h.session.start(startOptions);
      openTurnAndPlay(h);
      h.socket().emit(endedEvent());
      h.statuses.length = 0;
      h.listeners.onMuted.mockClear();

      await drainPlayback(h.context);

      expect(h.statuses).toEqual(['listening']);
      expect(h.listeners.onMuted).toHaveBeenCalledWith(false);
    });

    it('re-arms when audio drains first and the turn ends after', async () => {
      const h = harness();
      await h.session.start(startOptions);
      openTurnAndPlay(h);
      await drainPlayback(h.context);
      h.statuses.length = 0;
      h.listeners.onMuted.mockClear();

      h.socket().emit(endedEvent());

      expect(h.statuses).toEqual(['listening']);
      expect(h.listeners.onMuted).toHaveBeenCalledWith(false);
    });
  });

  describe('a turn the server kept refusing', () => {
    /**
     * The refusal comes from the server, but giving up on it does not: the
     * pipeline retries for as long as the audio is worth keeping and then
     * closes the turn itself, for a turn that never got a session id. Read as a
     * server-confirmed close, that left
     * no live line, no abandoned marker and no saved row — while the recorder,
     * which taps the microphone independently, kept the audio. A conversation
     * lost its last sentence that way, and the transcript never said so.
     */
    it('is reported as abandoned rather than vanishing', async () => {
      vi.useFakeTimers();
      const h = harness();
      await h.session.start(startOptions);

      h.talk();
      const start = h.socket().sent.find((e) => e.type === 'client.session.start');
      const turnId = start?.turnId;
      expect(turnId).toBeDefined();

      // Refused steadily for longer than the pipeline will hold the audio, so
      // the retry budget genuinely runs out rather than the loop simply ending.
      // The budget is a deadline now rather than a count of attempts, which is
      // why this is written as elapsed time.
      const CADENCE_MS = 800;
      for (let elapsed = 0; elapsed <= 21_000; elapsed += CADENCE_MS) {
        h.socket().emit({
          type: 'server.error',
          code: 'too_many_turns',
          message: 'too many turns in flight',
          turnId,
        });
        await vi.advanceTimersByTimeAsync(800);
      }
      vi.useRealTimers();

      // Null, not a session id: this turn never reached a server session, which
      // is exactly why the close had to be reported from here.
      expect(h.listeners.onTurnAbandoned).toHaveBeenCalledWith(null, 'too_many_turns');
    });

    /**
     * The marker alone cannot carry this turn, because it is keyed by a session
     * id the turn never received — so the log is the only durable trace it
     * leaves. Two production recordings each lost an utterance whose path could
     * not be established afterwards precisely because nothing wrote this down.
     */
    it('says in the log which path gave the turn up', async () => {
      vi.useFakeTimers();
      const h = harness();
      await h.session.start(startOptions);

      h.talk();
      const turnId = h.socket().sent.find((e) => e.type === 'client.session.start')?.turnId;

      const CADENCE_MS = 800;
      for (let elapsed = 0; elapsed <= 21_000; elapsed += CADENCE_MS) {
        h.socket().emit({
          type: 'server.error',
          code: 'too_many_turns',
          message: 'too many turns in flight',
          turnId,
        });
        await vi.advanceTimersByTimeAsync(CADENCE_MS);
      }
      vi.useRealTimers();

      const lines = h.listeners.onLog.mock.calls.map(([line]) => line as string);
      const abandoned = lines.filter((line) => line.includes('abandoned'));

      // TWO lines for one turn, and that is the behaviour rather than a fault in
      // the test. Two layers give this turn up on their own deadlines: the
      // ordering layer stops waiting for audio that never came, and five seconds
      // later the pipeline stops retrying the refusal. Both call `abandonTurn`,
      // so both were always reported — the log is simply the first thing that
      // makes the pair visible, which is what it is for.
      expect(abandoned).toHaveLength(2);

      // The reason AND the outcome it maps to, so a reader of the log does not
      // have to know `outcomeFor` to tell one path from the other. These two are
      // the whole point: the same turn, two different givers-up.
      expect(abandoned[0]).toContain('stalled -> dropped');
      expect(abandoned[1]).toContain('too_many_turns -> rejected');

      // Named as absent rather than omitted: "no session id" is the diagnostic
      // fact about a turn refused before the server ever named one, not a
      // missing field.
      for (const line of abandoned) expect(line).toContain('sessionId=none');
    });
  });

  describe('a turn refused because its language cannot be served', () => {
    /**
     * Refused inside the server's `start()`, like `too_many_turns`, so no
     * session id and no `server.session.ended` ever exist for it. Keyed on the
     * missing id rather than on the code, so the log line and the marker are
     * filed the moment the refusal lands.
     */
    it('is reported as abandoned and logged as rejected', async () => {
      const h = harness();
      await h.session.start(startOptions);

      h.talk();
      const turnId = h.socket().sent.find((e) => e.type === 'client.session.start')?.turnId;
      expect(turnId).toBeDefined();

      h.socket().emit({
        type: 'server.error',
        code: 'language_unavailable',
        message: 'No speech engine serves this language right now',
        turnId,
      });

      expect(h.listeners.onTurnAbandoned).toHaveBeenCalledWith(null, 'language_unavailable');
      const lines = h.listeners.onLog.mock.calls.map(([line]) => line as string);
      expect(lines.filter((line) => line.includes('abandoned'))).toEqual([
        expect.stringContaining('language_unavailable -> rejected'),
      ]);
    });
  });

  describe('audio captured before the handshake lands', () => {
    it('holds it, then sends it in order once the session id arrives', async () => {
      const h = harness();
      await h.session.start(startOptions);

      h.talk();
      // The turn is open and the server has not answered yet.
      expect(h.socket().sent.map((e) => e.type)).toContain('client.session.start');
      expect(h.socket().audioFrames).toHaveLength(0);

      h.socket().emit(readyEvent('s1'));

      const frames = h.socket().audioFrames;
      expect(frames.length).toBeGreaterThan(0);
      expect(frames.map((f) => f.sequence)).toEqual(frames.map((_, index) => index));
      for (const frame of frames) expect(frame.sessionId).toBe('s1');
    });

    // The net for the detach in flushPending. A second answer to the handshake
    // finds the queue still holding what the first one sent — unless the flush
    // emptied it before iterating — and resends it with an advancing sequence,
    // which is exactly what the server's replay guard lets through. The
    // utterance doubles and nothing anywhere reports it.
    //
    // The two-turn test below does NOT cover this: onTurnOpen replaces `pending`
    // outright, so stale entries never survive into the next turn. Verified by
    // removing the detach and watching only this test go red.
    it('does not resend held audio when the handshake is answered twice', async () => {
      const h = harness();
      await h.session.start(startOptions);

      h.talk();
      h.socket().emit(readyEvent('s1'));
      const afterFirst = h.socket().audioFrames.length;
      expect(afterFirst).toBeGreaterThan(0);

      h.socket().emit(readyEvent('s1'));

      expect(h.socket().audioFrames).toHaveLength(afterFirst);
    });

    it('keeps audio unique and sequences contiguous across two turns', async () => {
      const h = harness();
      await h.session.start(startOptions);

      h.talk();
      h.socket().emit(readyEvent('s1'));
      h.talk(4);
      h.hush();
      h.socket().emit(endedEvent());
      await drainPlayback(h.context);

      h.talk();
      h.socket().emit(readyEvent('s2'));
      h.talk(4);

      const payloads = h.socket().audioFrames.map((f) => f.payload);
      expect(payloads.length).toBeGreaterThan(0);
      expect(new Set(payloads).size).toBe(payloads.length);
    });
  });

  /**
   * A pause is the one state that has to look like a teardown to the speaker and
   * like nothing at all to everything else. Every test here is about that gap.
   *
   * Continuous settings throughout, because that is what the web panel runs and
   * because the single-turn path parks the pump between turns for its own
   * reasons — which would hide whether the pause is what stopped capture.
   */
  describe('pausing', () => {
    const continuous = { runtime: { maxInFlight: 3 } };

    it('gives back nothing it is holding', async () => {
      const h = harness(continuous);
      await h.session.start(startOptions);

      h.session.pause();

      expect(h.socket().closed).toBe(0);
      expect(h.context.closed).toBe(0);
      expect(h.stream.tracks[0]!.stopped).toBe(0);
      expect(h.listeners.onStopped).not.toHaveBeenCalled();
      expect(h.session.isRunning).toBe(true);
      expect(h.session.isPaused).toBe(true);
    });

    it('closes the turn it interrupts instead of abandoning it', async () => {
      const h = harness(continuous);
      await h.session.start(startOptions);
      h.talk();
      h.socket().emit(readyEvent('s1'));

      h.session.pause();

      // The sentence the speaker had already finished still gets translated: the
      // turn is ended the ordinary way rather than left for the server to sweep.
      expect(h.socket().sent).toContainEqual({ type: 'client.session.end', sessionId: 's1' });
    });

    it('does not record the interrupted turn as a forced cut', async () => {
      const h = harness(continuous);
      await h.session.start(startOptions);
      h.talk();
      h.socket().emit(readyEvent('s1'));

      h.session.pause();
      h.socket().emit(endedEvent('s1'));

      // `cutForced` is this tab's length ceiling cutting someone off mid-word,
      // and it is read as the right-censoring signal of the turn-length
      // distribution. A pause is not a cut, and filing it as one biases that.
      expect(h.listeners.onTurnCaptured).toHaveBeenCalledWith(
        expect.objectContaining({ cutForced: false }),
      );
    });

    it('stops capture, and resuming starts it again on the same socket', async () => {
      const h = harness(continuous);
      await h.session.start(startOptions);
      const socket = h.socket();
      const startsBefore = socket.sent.filter((e) => e.type === 'client.session.start').length;

      h.session.pause();
      h.talk();
      h.hush();

      expect(socket.sent.filter((e) => e.type === 'client.session.start')).toHaveLength(
        startsBefore,
      );

      h.session.resume();
      h.talk();

      expect(socket.sent.filter((e) => e.type === 'client.session.start').length).toBeGreaterThan(
        startsBefore,
      );
      // The same socket throughout — resuming is not a reconnect.
      expect(h.sockets).toHaveLength(1);
      expect(socket.closed).toBe(0);
    });

    it('zeroes the meter, which reports an edge rather than a level', async () => {
      const h = harness(continuous);
      await h.session.start(startOptions);
      h.talk();
      h.listeners.onLevel.mockClear();

      h.session.pause();

      expect(h.listeners.onLevel).toHaveBeenCalledWith(0);
    });

    // The defect this latch exists for. A pause does not interrupt the
    // translation already draining, so frames keep arriving — and each one used
    // to report `playing`, putting the label back a few milliseconds after the
    // user pressed Pause.
    it('holds the paused status against the translation still draining', async () => {
      const h = harness(continuous);
      await h.session.start(startOptions);
      openTurnAndPlay(h);

      h.session.pause();
      h.statuses.length = 0;
      h.socket().emit(audioFrameEvent('s1'));

      expect(h.statuses).not.toContain('playing');
      expect(h.session.isPaused).toBe(true);
    });

    it('lets teardown outrank the pause', async () => {
      const h = harness(continuous);
      await h.session.start(startOptions);
      h.session.pause();
      h.statuses.length = 0;

      h.session.stop();

      expect(h.statuses).toEqual(['idle']);
      expect(h.listeners.onStopped).toHaveBeenCalledTimes(1);
      expect(h.session.isPaused).toBe(false);
    });

    it('ignores a second pause and a resume that was never paused', async () => {
      const h = harness(continuous);
      await h.session.start(startOptions);

      h.session.resume(); // never paused
      h.session.pause();
      h.statuses.length = 0;
      h.session.pause(); // already paused

      expect(h.statuses).toEqual([]);
    });

    /**
     * A pause stops the conversation's clock, so the session records when. The
     * clock is driven by hand: every assertion here is about which instant an
     * interval opened or closed at, and a real clock would make those ranges.
     */
    describe('recording when it was paused', () => {
      let now = 0;
      const at = (ms: number) => {
        now = ms;
      };
      beforeEach(() => {
        now = 1_000;
        vi.spyOn(Date, 'now').mockImplementation(() => now);
      });
      afterEach(() => {
        vi.restoreAllMocks();
      });

      it('opens an interval on pause and closes it on resume', async () => {
        const h = harness(continuous);
        await h.session.start(startOptions);

        at(5_000);
        h.session.pause();
        expect(h.session.pauseIntervals).toEqual([{ startedAt: 5_000, endedAt: null }]);

        at(8_000);
        h.session.resume();

        expect(h.session.pauseIntervals).toEqual([{ startedAt: 5_000, endedAt: 8_000 }]);
        expect(h.listeners.onPauses).toHaveBeenLastCalledWith([
          { startedAt: 5_000, endedAt: 8_000 },
        ]);
      });

      it('counts only the paused time before an instant, an open pause up to it', async () => {
        const h = harness(continuous);
        await h.session.start(startOptions);
        at(2_000);
        h.session.pause();
        at(3_000);
        h.session.resume();
        at(10_000);
        h.session.pause();

        expect(h.session.pausedBefore(1_500)).toBe(0);
        expect(h.session.pausedBefore(2_500)).toBe(500);
        expect(h.session.pausedBefore(9_000)).toBe(1_000);
        // Still paused: the open interval counts up to the instant asked about.
        expect(h.session.pausedBefore(12_000)).toBe(3_000);
      });

      it('closes the open interval when the conversation ends while paused', async () => {
        const h = harness(continuous);
        await h.session.start(startOptions);
        at(4_000);
        h.session.pause();

        at(9_000);
        h.session.finish();

        // At the press, not at the drain: the tail is the conversation's own time.
        expect(h.session.pauseIntervals).toEqual([{ startedAt: 4_000, endedAt: 9_000 }]);
      });

      it('closes the open interval when torn down while paused, and keeps it after', async () => {
        const h = harness(continuous);
        await h.session.start(startOptions);
        at(4_000);
        h.session.pause();

        at(6_000);
        h.session.stop();

        // Kept past `stop`: the save that stores the total runs once this is idle.
        expect(h.session.pauseIntervals).toEqual([{ startedAt: 4_000, endedAt: 6_000 }]);
      });

      it('records nothing for a pause the session refused', async () => {
        const h = harness(continuous);
        await h.session.start(startOptions);
        h.session.finish();

        h.session.pause();

        expect(h.session.pauseIntervals).toEqual([]);
      });

      it('starts the next conversation with no pauses', async () => {
        const h = harness(continuous);
        await h.session.start(startOptions);
        h.session.pause();
        h.session.stop();

        await h.session.start(startOptions);

        expect(h.session.pauseIntervals).toEqual([]);
        expect(h.listeners.onPauses).toHaveBeenLastCalledWith([]);
      });
    });
  });

  /**
   * Ending a conversation used to cut three things in one press: capture, the
   * turn the server was still translating, and whatever was mid-word in the
   * loudspeaker. Every test here is about the last two surviving the first.
   */
  describe('ending gracefully', () => {
    const continuous = { runtime: { maxInFlight: 3 } };

    it('turns the microphone off at once, and nothing else', async () => {
      const h = harness(continuous);
      await h.session.start(startOptions);
      openTurnAndPlay(h);
      const socket = h.socket();
      const sentBefore = socket.sent.length;

      h.session.finish();

      expect(h.stream.tracks[0]!.stopped).toBe(1);
      // The answer is still coming over it, so it stays open.
      expect(socket.closed).toBe(0);
      expect(h.context.closed).toBe(0);
      expect(h.listeners.onStopped).not.toHaveBeenCalled();

      // And no further speech reaches the wire.
      h.talk();
      expect(socket.sent).toHaveLength(sentBefore);
    });

    it('closes the turn being spoken instead of abandoning it', async () => {
      const h = harness(continuous);
      await h.session.start(startOptions);
      h.talk();
      h.socket().emit(readyEvent('s1'));

      h.session.finish();

      expect(h.socket().sent).toContainEqual({ type: 'client.session.end', sessionId: 's1' });
    });

    it('ends by itself once the tail has been spoken', async () => {
      let sink!: RecordingSink;
      const h = harness({ ...continuous, sink: (s) => (sink = s) });
      await h.session.start(startOptions);
      openTurnAndPlay(h);

      h.session.finish();
      expect(h.listeners.onStopped).not.toHaveBeenCalled();

      h.socket().emit(endedEvent('s1')); // the server finished translating
      sink.drain(sink.onlyTurnKey); // and the loudspeaker finished with it
      await flushMicrotasks();

      expect(h.statuses.at(-1)).toBe('idle');
      expect(h.listeners.onStopped).toHaveBeenCalledTimes(1);
      expect(h.socket().closed).toBe(1);
    });

    it('tears down immediately when there is no tail to wait for', async () => {
      const h = harness(continuous);
      await h.session.start(startOptions);

      h.session.finish();
      await flushMicrotasks();

      expect(h.statuses.at(-1)).toBe('idle');
      expect(h.listeners.onStopped).toHaveBeenCalledTimes(1);
    });

    // Settling the transcript can join turns into a block that did not exist a
    // moment ago, and the server can only answer it over this socket.
    it('offers the drain to the caller before the socket closes', async () => {
      const h = harness(continuous);
      await h.session.start(startOptions);
      let release!: () => void;
      h.listeners.onDrained.mockImplementation(() => {
        expect(h.socket().closed).toBe(0);
        return new Promise<void>((resolve) => (release = resolve));
      });

      h.session.finish();
      await flushMicrotasks();
      expect(h.listeners.onDrained).toHaveBeenCalledTimes(1);
      expect(h.listeners.onStopped).not.toHaveBeenCalled();

      release();
      await flushMicrotasks();
      expect(h.listeners.onStopped).toHaveBeenCalledTimes(1);
      expect(h.socket().closed).toBe(1);
    });

    it('holds the run open for a block asked while settling', async () => {
      const h = harness(continuous);
      await h.session.start(startOptions);
      h.listeners.onDrained.mockImplementation(() => h.session.retranslateBlock(['x', 'y']));

      h.session.finish();
      await flushMicrotasks();
      expect(h.socket().sent).toContainEqual({
        type: 'client.block.retranslate',
        segmentIds: ['x', 'y'],
      });
      expect(h.listeners.onStopped).not.toHaveBeenCalled();

      h.socket().emit({
        type: 'server.block.translated',
        segmentIds: ['x', 'y'],
        translations: { en: 'whole' },
      });
      expect(h.listeners.onStopped).toHaveBeenCalledTimes(1);
    });

    it('ends the run when settling fails, and says why', async () => {
      const h = harness(continuous);
      await h.session.start(startOptions);
      h.listeners.onDrained.mockRejectedValue(new Error('boom'));

      h.session.finish();
      await flushMicrotasks();

      expect(h.listeners.onStopped).toHaveBeenCalledTimes(1);
      expect(h.listeners.onLog).toHaveBeenCalledWith(expect.stringContaining('boom'));
    });

    it('does not end a run that was cut while it settled', async () => {
      const h = harness(continuous);
      await h.session.start(startOptions);
      let release!: () => void;
      h.listeners.onDrained.mockImplementation(
        () => new Promise<void>((resolve) => (release = resolve)),
      );

      h.session.finish();
      await flushMicrotasks();
      h.session.finish(); // the second press cuts it
      expect(h.listeners.onStopped).toHaveBeenCalledTimes(1);

      await h.session.start(startOptions);
      release();
      await flushMicrotasks();

      expect(h.listeners.onStopped).toHaveBeenCalledTimes(1);
      expect(h.session.isRunning).toBe(true);
    });

    it('holds the finishing status against the tail still playing', async () => {
      const h = harness(continuous);
      await h.session.start(startOptions);
      openTurnAndPlay(h);

      h.session.finish();
      expect(h.statuses.at(-1)).toBe('finishing');
      h.statuses.length = 0;
      h.socket().emit(audioFrameEvent('s1'));

      expect(h.statuses).not.toContain('playing');
    });

    // Someone pressing End twice is saying the tail is too long. The honest
    // answer is to cut it, not to explain why it is still talking.
    it('cuts the tail when asked a second time', async () => {
      const h = harness(continuous);
      await h.session.start(startOptions);
      openTurnAndPlay(h);

      h.session.finish();
      h.session.finish();

      expect(h.socket().closed).toBe(1);
      expect(h.context.closed).toBe(1);
      expect(h.listeners.onStopped).toHaveBeenCalledTimes(1);
    });

    // The last block is asked for as its last piece lands, just before the
    // drain completes, and its answer is what the saved record keeps.
    it('holds a finished drain open for a block answer still on its way', async () => {
      const h = harness(continuous);
      await h.session.start(startOptions);
      h.session.retranslateBlock(['x', 'y']);
      expect(h.socket().sent.filter((e) => e.type === 'client.block.retranslate')).toHaveLength(1);

      h.session.finish();
      expect(h.listeners.onStopped).not.toHaveBeenCalled();

      h.socket().emit({
        type: 'server.block.translated',
        segmentIds: ['x', 'y'],
        translations: { en: 'whole' },
      });
      expect(h.listeners.onStopped).toHaveBeenCalledTimes(1);
    });

    it('stops waiting for a block answer that never comes', async () => {
      vi.useFakeTimers();
      const h = harness(continuous);
      await h.session.start(startOptions);
      h.session.retranslateBlock(['x', 'y']);

      h.session.finish();
      // A server from before block retranslation never answers.
      await vi.advanceTimersByTimeAsync(3_000);

      expect(h.listeners.onStopped).toHaveBeenCalledTimes(1);
    });

    it('gives up on a drain that never completes', async () => {
      vi.useFakeTimers();
      const h = harness(continuous);
      await h.session.start(startOptions);
      openTurnAndPlay(h);

      h.session.finish();
      expect(h.listeners.onStopped).not.toHaveBeenCalled();

      // A reply that never comes: without the deadline the panel would sit on
      // `finishing` with no way out but a reload.
      await vi.advanceTimersByTimeAsync(20_000);

      expect(h.listeners.onStopped).toHaveBeenCalledTimes(1);
      expect(h.statuses.at(-1)).toBe('idle');
    });

    /**
     * The window nothing else covers: `connecting` is reported before the
     * microphone prompt is answered, so this is the FIRST thing a first-time
     * visitor can press. It used to do nothing at all, and then the conversation
     * started anyway when they allowed the prompt they had just decided against.
     */
    it('cancels a start that has not finished connecting', async () => {
      const stream = new FakeMediaStream();
      let releaseMic!: (stream: FakeMediaStream) => void;
      let reachedMic!: () => void;
      const atMic = new Promise<void>((resolve) => (reachedMic = resolve));
      const h = harness({
        openMicrophone: () => {
          reachedMic();
          return new Promise<FakeMediaStream>((resolve) => (releaseMic = resolve));
        },
      });

      const started = h.session.start(startOptions);
      expect(h.statuses.at(-1)).toBe('connecting');

      // The microphone prompt is the one step here that waits on a human, and
      // it is asked for right after the worklet loads — before the socket
      // even exists — so this is the window the press actually has to reach.
      await atMic;

      h.session.finish();
      expect(h.statuses.at(-1)).toBe('idle');

      // The prompt is answered after the press, which is the ordinary order —
      // it waits for a human, and the press is what the human did first.
      releaseMic(stream);
      await started;

      expect(h.session.isRunning).toBe(false);
      expect(h.statuses).not.toContain('listening');
      // The abandoned run gives back the microphone it was waiting on. It
      // never got as far as a socket, so there is none to give back.
      expect(stream.tracks[0]!.stopped).toBe(1);
      expect(h.sockets).toHaveLength(0);
    });

    it('refuses to pause a conversation that is already ending', async () => {
      const h = harness(continuous);
      await h.session.start(startOptions);
      openTurnAndPlay(h);

      h.session.finish();
      h.statuses.length = 0;
      h.session.pause();

      expect(h.statuses).toEqual([]);
      expect(h.session.isPaused).toBe(false);
    });
  });

  describe('teardown', () => {
    // The first stale checkpoint. Nothing past the context exists yet — the
    // microphone is not asked for until the worklet module has loaded, and the
    // socket does not exist until after that — so a run stopped here gives
    // back only the context.
    it('closes only the context when stopped while the worklet module is still loading', async () => {
      let reachedModule!: () => void;
      const atModule = new Promise<void>((resolve) => (reachedModule = resolve));
      let releaseModule!: () => void;

      const h = harness({
        addModule: () => {
          reachedModule();
          return new Promise<void>((resolve) => (releaseModule = resolve));
        },
      });

      const started = h.session.start(startOptions);
      await atModule;
      h.session.stop();
      releaseModule();
      await started;

      // Neither the microphone nor the socket had been asked for yet.
      expect(h.sockets).toHaveLength(0);
      expect(h.stream.tracks[0]!.stopped).toBe(0);
      expect(h.context.closed).toBe(1);
    });

    // The second stale checkpoint. The microphone permission prompt is
    // showing, but the socket — created only once the microphone resolves —
    // still does not exist.
    it('releases the microphone and the context when stopped while the microphone permission is pending', async () => {
      let reachedMic!: () => void;
      const atMic = new Promise<void>((resolve) => (reachedMic = resolve));
      let releaseMic!: (stream: FakeMediaStream) => void;
      const stream = new FakeMediaStream();

      const h = harness({
        openMicrophone: () => {
          reachedMic();
          return new Promise<FakeMediaStream>((resolve) => (releaseMic = resolve));
        },
      });

      const started = h.session.start(startOptions);
      await atMic;
      h.session.stop();
      releaseMic(stream);
      await started;

      expect(stream.tracks[0]!.stopped).toBe(1);
      expect(h.sockets).toHaveLength(0);
      expect(h.context.closed).toBe(1);
    });

    // The third and last stale checkpoint, and the one the reorder moved here
    // on purpose: by the time the socket is connecting, the microphone is
    // already open and its worklet edge already wired, so a run superseded
    // here must give back all three — the live microphone edge included —
    // not just the socket and the context.
    it('releases the microphone, the socket and the context when stopped while the socket is still connecting', async () => {
      let reachedConnect!: () => void;
      const atConnect = new Promise<void>((resolve) => (reachedConnect = resolve));
      let releaseConnect!: () => void;

      class SlowSocket extends FakeTranslateSocket {
        override connect(): Promise<void> {
          reachedConnect();
          return new Promise<void>((resolve) => (releaseConnect = resolve));
        }
      }

      const h = harness({ createSocket: (handlers) => new SlowSocket(handlers) });

      const started = h.session.start(startOptions);
      await atConnect;
      h.session.stop();
      releaseConnect();
      await started;

      expect(h.socket().closed).toBe(1);
      expect(h.stream.tracks[0]!.stopped).toBe(1);
      expect(h.context.closed).toBe(1);
      // The worklet edge feeding it, wired the moment the microphone resolved.
      expect(h.context.disconnectedSources).toBe(1);
    });

    it('survives being stopped twice without releasing anything again', async () => {
      const h = harness();
      await h.session.start(startOptions);

      h.session.stop();
      expect(() => h.session.stop()).not.toThrow();

      expect(h.stream.tracks[0]!.stopped).toBe(1);
      expect(h.context.closed).toBe(1);
    });

    // A stale start must release only what it built. Resetting the shared state
    // would blank the id of the run already in progress, after which every block
    // lands in `pending` and is never flushed: microphone open, meter moving,
    // nothing reaching the server and no error anywhere.
    it('does not let a stale start wipe the run that replaced it', async () => {
      const streams = [new FakeMediaStream(), new FakeMediaStream()];
      let releaseFirst!: (stream: FakeMediaStream) => void;
      let reachedFirstMic!: () => void;
      const atFirstMic = new Promise<void>((resolve) => (reachedFirstMic = resolve));
      let call = 0;
      const h = harness({
        openMicrophone: () => {
          call += 1;
          if (call === 1) {
            reachedFirstMic();
            return new Promise<FakeMediaStream>((resolve) => (releaseFirst = resolve));
          }
          return Promise.resolve(streams[1]!);
        },
      });

      // The microphone is asked for right after the worklet loads, before the
      // socket even exists, so the first run only has to be let as far as its
      // own context before it can be superseded there.
      const first = h.session.start(startOptions);
      await atFirstMic;
      h.session.stop();
      await h.session.start(startOptions);

      h.talk();
      h.socket().emit(readyEvent('s2'));
      const before = h.socket().audioFrames.length;
      expect(before).toBeGreaterThan(0);

      // The abandoned run finally gets its microphone.
      releaseFirst(streams[0]!);
      await first;

      h.talk(4);
      const after = h.socket().audioFrames.length;
      expect(after).toBeGreaterThan(before);
      expect(streams[0]!.tracks[0]!.stopped).toBe(1);
    });

    // The same stale run, failing instead of succeeding. Every checkpoint on the
    // way down `start()` asks whether it still owns the run; the error path did
    // not, so a microphone the user refused *after* moving on tore down the run
    // they had moved on to — and blamed it for a permission prompt it never
    // raised. Late refusals are ordinary: the prompt waits for a human.
    it('does not let a failing stale start tear down the run that replaced it', async () => {
      let refuseFirst!: (reason: Error) => void;
      let reachedFirstMic!: () => void;
      const atFirstMic = new Promise<void>((resolve) => (reachedFirstMic = resolve));
      let call = 0;
      const h = harness({
        openMicrophone: () => {
          call += 1;
          if (call === 1) {
            reachedFirstMic();
            return new Promise<FakeMediaStream>((_, reject) => (refuseFirst = reject));
          }
          return Promise.resolve(new FakeMediaStream());
        },
      });

      const first = h.session.start(startOptions);
      await atFirstMic;
      h.session.stop();
      await h.session.start(startOptions);

      h.talk();
      h.socket().emit(readyEvent('s2'));
      const before = h.socket().audioFrames.length;
      expect(before).toBeGreaterThan(0);

      // The abandoned run's microphone request is finally refused.
      refuseFirst(new Error('Permission denied'));
      await first;

      expect(h.session.isRunning).toBe(true);
      h.talk(4);
      expect(h.socket().audioFrames.length).toBeGreaterThan(before);
      // Nor may it put its own failure in front of a conversation that is fine.
      expect(h.errors).not.toContain('Permission denied');
    });
  });

  /**
   * The two headline numbers of continuous capture — capture coverage and how far
   * the translation drifts behind the speaker — exist only here. The server cannot
   * know when someone started speaking or when a loudspeaker made a sound.
   */
  describe('reporting turn metrics', () => {
    const metricsOf = (h: ReturnType<typeof harness>) =>
      h
        .socket()
        .sent.filter((e) => e.type === 'client.turn.metrics')
        .map((e) => e.metrics!);

    it('says nothing unless asked to', async () => {
      const h = harness();
      await h.session.start(startOptions);
      openTurnAndPlay(h);
      h.socket().emit(endedEvent());

      expect(metricsOf(h)).toHaveLength(0);
    });

    it('files a row once the closed turn has played out', async () => {
      const h = harness({ runtime: { reportMetrics: true } });
      await h.session.start(startOptions);
      openTurnAndPlay(h);

      h.socket().emit(endedEvent());
      // Still sounding: whether it was heard is not final yet.
      expect(metricsOf(h)).toHaveLength(0);
      await drainPlayback(h.context);

      const rows = metricsOf(h);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ sessionId: 's1', outcome: 'played' });
      expect(rows[0]!.capturedMs).toBeGreaterThan(0);
      expect(rows[0]!.speechStartedAt).toBeGreaterThan(0);
      expect(rows[0]!.firstAudioPlayedAt).toBeGreaterThan(0);
    });

    /**
     * Filed at close, a turn whose audio was queued behind an earlier turn's had
     * not sounded yet and was reported `no_audio` — 9 of 18 spoken turns in
     * production on 2026-10-01, every one of which the server had completed
     * with audio.
     */
    it('reports a turn queued behind another as played once it sounds', async () => {
      let sink: RecordingSink | undefined;
      const h = harness({
        runtime: { reportMetrics: true, continuous: true, maxInFlight: 3 },
        sink: (s) => {
          sink = s;
        },
      });
      await h.session.start(startOptions);
      h.talk();
      h.hush();
      h.talk();
      h.hush();
      const [t1, t2] = h
        .socket()
        .sent.filter((e) => e.type === 'client.session.start')
        .map((e) => e.turnId);
      h.socket().emit({ ...readyEvent('s1'), turnId: t1 } as ServerEvent);
      h.socket().emit({ ...readyEvent('s2'), turnId: t2 } as ServerEvent);
      h.socket().emit(audioFrameEvent('s1'));
      h.socket().emit(audioFrameEvent('s2'));

      // The second turn closes while the first is still speaking.
      h.socket().emit(endedEvent('s2'));
      expect(metricsOf(h)).toHaveLength(0);

      h.socket().emit(endedEvent('s1'));
      sink!.drain(sink!.enqueued[0]!.turnKey);
      // Held until now, and only now does the second turn sound.
      expect(metricsOf(h).map((r) => r.sessionId)).toEqual(['s1']);
      sink!.drain(sink!.enqueued[1]!.turnKey);

      const rows = metricsOf(h);
      expect(rows.map((r) => [r.sessionId, r.outcome])).toEqual([
        ['s1', 'played'],
        ['s2', 'played'],
      ]);
      expect(rows[1]!.firstAudioPlayedAt).toBeGreaterThan(0);
    });

    it('still files a row for a turn sounding when the session stops', async () => {
      const h = harness({ runtime: { reportMetrics: true } });
      await h.session.start(startOptions);
      openTurnAndPlay(h);
      h.socket().emit(endedEvent());
      const socket = h.socket();

      h.session.stop();

      const rows = socket.sent.filter((e) => e.type === 'client.turn.metrics');
      expect(rows).toHaveLength(1);
      expect(rows[0]!.metrics).toMatchObject({ sessionId: 's1', outcome: 'played' });
    });

    /**
     * The plan's sharpest point about this channel. A turn refused at the ceiling,
     * dropped, or failed never produces audio — so filing rows only when a turn
     * finishes PLAYING would omit exactly those turns. Coverage would then measure
     * the success rate of playback rather than the coverage of capture, and would
     * look its best at the moment the pipeline was at its worst.
     */
    it('files a row for a turn that failed and never played', async () => {
      const h = harness({ runtime: { reportMetrics: true } });
      await h.session.start(startOptions);
      h.talk();
      h.hush();
      h.socket().emit(readyEvent('s1'));

      h.socket().emit({
        type: 'server.error',
        code: 'turn_failed',
        message: 'Translation failed',
        sessionId: 's1',
      });

      const rows = metricsOf(h);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ outcome: 'error', sessionId: 's1' });
      expect(rows[0]!.firstAudioPlayedAt).toBeUndefined();
      // The captured audio still counts towards coverage: it was captured.
      expect(rows[0]!.capturedMs).toBeGreaterThan(0);
    });

    it('reports a turn that ended carrying no audio as no_audio', async () => {
      const h = harness({ runtime: { reportMetrics: true } });
      await h.session.start(startOptions);
      h.talk();
      h.hush();
      h.socket().emit(readyEvent('s1'));

      h.socket().emit({
        type: 'server.session.ended',
        reason: 'no_audio',
        sessionId: 's1',
      });

      expect(metricsOf(h)[0]).toMatchObject({ outcome: 'no_audio' });
    });

    /**
     * The server's own speech gate refused this turn quietly — no final, no
     * vector, no error banner, just this close reason. Reported the same as
     * `no_audio`: nothing was heard either way.
     */
    it('reports a gated no-speech turn as no_audio', async () => {
      const h = harness({ runtime: { reportMetrics: true } });
      await h.session.start(startOptions);
      h.talk();
      h.hush();
      h.socket().emit(readyEvent('s1'));

      h.socket().emit({
        type: 'server.session.ended',
        reason: 'no_speech',
        sessionId: 's1',
      });

      expect(metricsOf(h)[0]).toMatchObject({ outcome: 'no_audio' });
    });

    /**
     * `voice_off` is the server's word for a turn that SUCCEEDED and was never
     * meant to be spoken — `turn-timeline.ts` says so in those terms. It reached
     * `outcomeFor`'s unknown-reason fall-through and was filed as `error`, so
     * every text-only turn looked like a failure. Measured in production on
     * 2026-08-31: 21 of 21 client rows said `error` while the server said
     * `completed: true` for 16 of 17.
     */
    it('reports a turn ended with voice off as no_audio, not error', async () => {
      const h = harness({ runtime: { reportMetrics: true } });
      await h.session.start(startOptions);
      h.talk();
      h.hush();
      h.socket().emit(readyEvent('s1'));

      h.socket().emit({
        type: 'server.session.ended',
        reason: 'voice_off',
        sessionId: 's1',
      });

      expect(metricsOf(h)[0]).toMatchObject({ outcome: 'no_audio' });
    });

    /**
     * The listener was there and heard less than the whole turn. A delivery
     * failure, not a turn failure — the translation itself completed.
     */
    it('reports unsupported audio as dropped, not error', async () => {
      const h = harness({ runtime: { reportMetrics: true } });
      await h.session.start(startOptions);
      h.talk();
      h.hush();
      h.socket().emit(readyEvent('s1'));

      h.socket().emit({
        type: 'server.session.ended',
        reason: 'unsupported_audio',
        sessionId: 's1',
      });

      expect(metricsOf(h)[0]).toMatchObject({ outcome: 'dropped' });
    });

    /**
     * The speech engine served another turn past this one's wait: the
     * transcript arrived and the audio never came. Dropped, like the case above
     * — reported as `error` it would repeat the `voice_off` mis-filing.
     */
    it('reports a busy speech engine as dropped, not error', async () => {
      const h = harness({ runtime: { reportMetrics: true } });
      await h.session.start(startOptions);
      h.talk();
      h.hush();
      h.socket().emit(readyEvent('s1'));

      h.socket().emit({
        type: 'server.session.ended',
        reason: 'engine_busy',
        sessionId: 's1',
      });

      expect(metricsOf(h)[0]).toMatchObject({ outcome: 'dropped' });
    });

    /**
     * `idle_timeout` STAYS an error, and is named so that it is a decision
     * rather than the fall-through catching it by accident. The server pairs it
     * with a `turn_abandoned` failure.
     */
    it('reports an idle timeout as error, named rather than defaulted', async () => {
      const h = harness({ runtime: { reportMetrics: true } });
      await h.session.start(startOptions);
      h.talk();
      h.hush();
      h.socket().emit(readyEvent('s1'));

      h.socket().emit({
        type: 'server.session.ended',
        reason: 'idle_timeout',
        sessionId: 's1',
      });

      expect(metricsOf(h)[0]).toMatchObject({ outcome: 'error' });
    });

    /**
     * The fall-through must survive. `server.session.ended.reason` is
     * `z.string()` on the wire, so a reason this client has never heard of is
     * always possible and must not be filed as a success.
     */
    it('still files an unrecognised reason as error', async () => {
      const h = harness({ runtime: { reportMetrics: true } });
      await h.session.start(startOptions);
      h.talk();
      h.hush();
      h.socket().emit(readyEvent('s1'));

      h.socket().emit({
        type: 'server.session.ended',
        reason: 'something_this_client_predates',
        sessionId: 's1',
      });

      expect(metricsOf(h)[0]).toMatchObject({ outcome: 'error' });
    });

    // A turn cut at the length ceiling ends mid-sentence, so its translation is
    // missing context the next turn carries. The row has to say which kind of turn
    // it was rather than leaving that quality drop looking like a pipeline fault.
    it('marks a turn the ceiling cut', async () => {
      const h = harness({
        runtime: { reportMetrics: true, continuous: true, fullDuplex: true, maxUtteranceMs: 2000 },
      });
      await h.session.start(startOptions);

      // Talk past the ceiling with no pause anywhere.
      h.talk(200);
      h.socket().emit(readyEvent('s1'));
      h.socket().emit({
        type: 'server.session.ended',
        reason: 'completed',
        sessionId: 's1',
      });

      const rows = metricsOf(h);
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.some((row) => row.cutForced)).toBe(true);
    });

    // A turn that never reached the server has no id to file a row against, and
    // the server keys and validates rows by its own id.
    it('files nothing for a turn with no server id', async () => {
      const h = harness({ runtime: { reportMetrics: true } });
      await h.session.start(startOptions);
      h.talk();
      h.hush();

      // No `ready` ever arrives; the conversation is torn down instead.
      h.session.stop();

      expect(metricsOf(h)).toHaveLength(0);
    });
  });

  describe('full duplex', () => {
    // Read through a getter rather than captured once: the flag exists to be
    // toggled between runs while measuring echo, and a value frozen at
    // construction would ignore every toggle after the first.
    it('reads the flag afresh at each start', async () => {
      let allowed = false;
      const reads: boolean[] = [];
      const h = harness({
        runtimeOptions: () => {
          reads.push(allowed);
          return { fullDuplex: allowed };
        },
      });

      await h.session.start(startOptions);
      h.session.stop();
      allowed = true;
      await h.session.start(startOptions);

      expect(reads).toEqual([false, true]);
    });
  });

  describe('start guard', () => {
    it('ignores a second start while one is already running', async () => {
      let opened = 0;
      const stream = new FakeMediaStream();
      const h = harness({
        openMicrophone: () => {
          opened += 1;
          return Promise.resolve(stream);
        },
      });

      await h.session.start(startOptions);
      h.listeners.onReset.mockClear();
      await h.session.start(startOptions);

      expect(opened).toBe(1);
      // A reset here would blank the transcript in front of the speaker.
      expect(h.listeners.onReset).not.toHaveBeenCalled();
    });
  });

  /**
   * `apps/web` attaches its `MediaRecorder` inside `openMicrophone` (see
   * `use-conversation-recording.ts`), so whatever this class does BEFORE that
   * call is a window during which speech is recorded but never reaches the
   * capture pump — the recording and the transcript then disagree about how
   * the conversation started. Asking for the microphone only once the
   * worklet has loaded is what closes that window.
   *
   * Waiting for the SOCKET as well, before wiring capture, used to close a
   * second window one step later instead of removing it: capture then went
   * live only once the handshake finished, so anything said while it was in
   * flight reached neither the recording nor the transcript. Capture is now
   * wired the instant the microphone resolves — before the socket even starts
   * connecting — and `describe('capture buffered before the socket
   * connects')` below is what that audio does from there.
   */
  describe('startup ordering', () => {
    class OrderedSocket extends FakeTranslateSocket {
      constructor(
        handlers: TranslateSocketHandlers,
        private readonly order: string[],
        private readonly captureIsLive: () => boolean,
      ) {
        super(handlers);
      }
      override connect(): Promise<void> {
        this.order.push(
          this.captureIsLive() ? 'socket.connect (capture already live)' : 'socket.connect',
        );
        return super.connect();
      }
    }

    it('asks for the microphone only after the worklet has loaded, and wires capture before the socket connects', async () => {
      const order: string[] = [];
      const h = harness({
        addModule: () => {
          order.push('worklet.addModule');
          return Promise.resolve();
        },
        createSocket: (handlers) =>
          new OrderedSocket(handlers, order, () => h.node.port.onmessage !== null),
        openMicrophone: () => {
          order.push('openMicrophone');
          return Promise.resolve(new FakeMediaStream());
        },
      });

      await h.session.start(startOptions);

      // Fails against the ordering this replaces, which connected the socket
      // before ever asking for the microphone, and fails just as hard against
      // an ordering that asks for the microphone first but wires capture only
      // once the socket answers.
      expect(order).toEqual([
        'worklet.addModule',
        'openMicrophone',
        'socket.connect (capture already live)',
      ]);
    });
  });

  /**
   * Wiring capture before the socket connects (above) closes the recorder
   * gap, but opens a narrower one of its own: audio captured while the
   * handshake is still in flight has nowhere to go yet, because the pipeline
   * that turns blocks into `client.audio.frame` events does not exist until
   * the socket answers. This is what proves that audio is held rather than
   * dropped, and reaches the pipeline in order once it is built.
   */
  describe('capture buffered before the socket connects', () => {
    class DeferredSocket extends FakeTranslateSocket {
      private resolver: (() => void) | null = null;

      override connect(): Promise<void> {
        this.connectCalls += 1;
        return new Promise<void>((resolve) => {
          this.resolver = resolve;
        });
      }

      /** Answer the handshake the test has been holding open. */
      finishConnect(): void {
        this.resolver?.();
        this.resolver = null;
      }
    }

    it('replays audio captured before the handshake into the pipeline, in order, once it is live', async () => {
      let deferred: DeferredSocket | undefined;
      const h = harness({
        createSocket: (handlers) => {
          deferred = new DeferredSocket(handlers);
          return deferred;
        },
      });

      const startPromise = h.session.start(startOptions);
      // Past `addModule` and `openMicrophone` — both resolve immediately in
      // this harness — and now blocked on the socket connect this test is
      // holding open. Capture is already wired at this point: nothing
      // delivered from here has anywhere real to go, but nothing is lost.
      await flushMicrotasks();
      h.talk();

      // Fails against the code this replaces: there, capture is not wired
      // until the socket has already connected, so this speech would already
      // be gone rather than merely waiting.
      expect(h.socket().sent).toHaveLength(0);

      deferred!.finishConnect();
      await startPromise;

      // The buffered speech reached the gate exactly as if the pipeline had
      // already existed when it arrived: a turn opened for it.
      expect(h.socket().sent.map((e) => e.type)).toContain('client.session.start');
      h.socket().emit(readyEvent('s1'));
      const frames = h.socket().audioFrames;
      expect(frames.length).toBeGreaterThan(0);
      // Contiguous from zero, the same check `describe('audio captured before
      // the handshake lands')` uses — a gap or a duplicate here would mean the
      // replay lost a block or sent one twice.
      expect(frames.map((f) => f.sequence)).toEqual(frames.map((_, index) => index));
    });
  });

  describe('failures', () => {
    it('reports a startup failure and lets go of what it had opened', async () => {
      const h = harness({
        createSocket: () => {
          throw new Error('Cannot reach the translator');
        },
      });

      await h.session.start(startOptions);

      expect(h.errors).toContain('Cannot reach the translator');
      // A plain throw is a failed start, and carries what was thrown so an app
      // can recognise an error of its own.
      expect(h.causes.at(-1)).toMatchObject({ source: 'client', code: 'start_failed' });
      expect((h.causes.at(-1)?.thrown as Error).message).toBe('Cannot reach the translator');
      // The microphone is asked for before the socket exists at all now, so a
      // socket that fails to even construct still has to give back what was
      // already open rather than leaving it running.
      expect(h.stream.tracks[0]!.stopped).toBe(1);
      expect(h.context.closed).toBeGreaterThan(0);
    });

    // Teardown deliberately does not clear the error: without it the user drops
    // back to idle with no explanation for why the conversation stopped.
    it('keeps the dropped-connection message after teardown', async () => {
      const h = harness();
      await h.session.start(startOptions);

      h.socket().drop();

      expect(h.errors[h.errors.length - 1]).toBe('Connection to the translator dropped');
      expect(h.causes.at(-1)).toEqual({ source: 'client', code: 'connection_lost' });
      expect(h.statuses[h.statuses.length - 1]).toBe('idle');
    });

    it('reports a handshake that never completed as connection_failed', async () => {
      const h = harness({
        createSocket: (handlers) => {
          const socket = new FakeTranslateSocket(handlers);
          socket.connect = () =>
            Promise.reject(
              new RealtimeClientError('connection_failed', 'Cannot reach the translator'),
            );
          return socket;
        },
      });

      await h.session.start(startOptions);

      expect(h.causes.at(-1)).toEqual({ source: 'client', code: 'connection_failed' });
      expect(h.statuses.at(-1)).toBe('idle');
    });

    it('reports a deliberate server close as connection_closed', async () => {
      const h = harness();
      await h.session.start(startOptions);

      h.socket().drop(4001, 'replaced');

      expect(h.causes.at(-1)).toEqual({ source: 'client', code: 'connection_closed' });
    });

    it('reports a transport error on an open socket as connection_error', async () => {
      const h = harness();
      await h.session.start(startOptions);

      h.socket().error();

      expect(h.causes.at(-1)).toEqual({ source: 'client', code: 'connection_error' });
    });
  });

  /**
   * With `reconnectOnDrop`, a dropped socket is replaced rather than ending the
   * conversation, and the turns it never answered are sent again on the new
   * one. On 2026-11-11 a drop between the browser and the edge ended a
   * conversation mid-sentence and lost the turn being translated.
   */
  describe('reconnecting after a drop', () => {
    const reconnecting = () => harness({ runtime: { reconnectOnDrop: true } });
    const reportsOn = (socket: FakeTranslateSocket) =>
      socket.sent.filter((e) => e.type === 'client.connection.report').map((e) => e.event);
    const startsOn = (socket: FakeTranslateSocket) =>
      socket.sent.filter((e) => e.type === 'client.session.start');

    /** Fake timers from here, and the schedule's midpoint: 500, 1500, 4000 ms. */
    function freezeClock(): void {
      vi.useFakeTimers();
      vi.spyOn(Math, 'random').mockReturnValue(0.5);
    }
    afterEach(() => vi.restoreAllMocks());

    it('without reconnectOnDrop a drop still ends the conversation with the same message', async () => {
      const h = harness();
      await h.session.start(startOptions);
      h.socket().drop();
      expect(h.errors.at(-1)).toBe('Connection to the translator dropped');
      expect(h.statuses.at(-1)).toBe('idle');
      expect(h.connections).toEqual([undefined]);
    });

    it('reconnects after a drop and returns to listening', async () => {
      const h = reconnecting();
      await h.session.start(startOptions);
      freezeClock();

      h.socket().drop();
      expect(h.statuses.at(-1)).toBe('reconnecting');
      await vi.advanceTimersByTimeAsync(500);

      expect(h.sockets).toHaveLength(2);
      expect(h.connections[0]?.resumeKey).toMatch(/^[A-Za-z0-9-]{8,64}$/);
      expect(h.connections[1]?.resumeKey).toBe(h.connections[0]?.resumeKey);
      expect(h.statuses.at(-1)).toBe('listening');
      expect(h.errors.filter(Boolean)).toEqual([]);
      expect(h.session.isRunning).toBe(true);
    });

    it('a new conversation gets a new resume key', async () => {
      const h = reconnecting();
      await h.session.start(startOptions);
      h.session.stop();
      await h.session.start(startOptions);
      expect(h.connections[1]?.resumeKey).not.toBe(h.connections[0]?.resumeKey);
    });

    it('resubmits the unanswered turn on the new socket and clears its old live line', async () => {
      const h = reconnecting();
      await h.session.start(startOptions);
      h.talk();
      h.socket().emit(readyEvent('s1'));
      h.hush();
      const first = h.socket();
      const [start] = startsOn(first);
      const sentBeforeDrop = first.audioFrames.length;
      freezeClock();

      first.drop();
      await vi.advanceTimersByTimeAsync(500);

      const second = h.socket();
      const restarts = startsOn(second);
      expect(restarts).toHaveLength(1);
      expect(restarts[0]?.turnId).toBe(start?.turnId);
      expect(restarts[0]?.options).toMatchObject({ resubmit: true });
      expect(h.listeners.onTurnAbandoned).toHaveBeenCalledWith('s1', 'resubmitted');

      second.emit(readyEvent('s2'));
      expect(second.audioFrames.length).toBe(sentBeforeDrop);
      expect(second.audioFrames.every((f) => f.sessionId === 's2')).toBe(true);
    });

    it('does not resubmit a turn whose final already arrived', async () => {
      const h = reconnecting();
      await h.session.start(startOptions);
      openTurnAndPlay(h, 's1');
      freezeClock();

      h.socket().drop();
      await vi.advanceTimersByTimeAsync(500);
      expect(startsOn(h.socket())).toEqual([]);
    });

    it('sends a connection report after reconnecting', async () => {
      const h = reconnecting();
      await h.session.start(startOptions);
      freezeClock();
      h.socket().drop();
      await vi.advanceTimersByTimeAsync(500);

      expect(reportsOn(h.socket())).toEqual([
        expect.objectContaining({
          type: 'client.connection.report',
          cause: 'closed',
          closeCode: 1006,
          wasClean: false,
          attempt: 1,
          resubmittedTurns: 0,
        }),
      ]);
    });

    it('a late close from the old socket does not tear down the new one', async () => {
      const h = reconnecting();
      await h.session.start(startOptions);
      freezeClock();
      const first = h.socket();
      first.drop();
      await vi.advanceTimersByTimeAsync(500);

      first.drop();
      await vi.advanceTimersByTimeAsync(10_000);
      expect(h.sockets).toHaveLength(2);
      expect(h.statuses.at(-1)).toBe('listening');
      expect(h.session.isRunning).toBe(true);
    });

    it("gives up after three failed attempts with today's error and stops", async () => {
      let built = 0;
      const h = harness({
        runtime: { reconnectOnDrop: true },
        createSocket: (handlers) => {
          const socket = new FakeTranslateSocket(handlers);
          built += 1;
          if (built > 1)
            socket.connect = () => Promise.reject(new Error('Cannot reach the translator'));
          return socket;
        },
      });
      await h.session.start(startOptions);
      freezeClock();

      h.socket().drop();
      await vi.advanceTimersByTimeAsync(500 + 1500 + 4000);

      expect(h.sockets).toHaveLength(4);
      expect(h.errors.at(-1)).toBe('Connection to the translator dropped');
      expect(h.causes.at(-1)).toEqual({ source: 'client', code: 'connection_lost' });
      expect(h.statuses.at(-1)).toBe('idle');
      expect(h.session.isRunning).toBe(false);
    });

    it('gives up on a reconnect handshake that stalls and tries again', async () => {
      let built = 0;
      const h = harness({
        runtime: { reconnectOnDrop: true },
        createSocket: (handlers) => {
          const socket = new FakeTranslateSocket(handlers);
          built += 1;
          if (built === 2) socket.connect = () => new Promise<void>(() => undefined);
          return socket;
        },
      });
      await h.session.start(startOptions);
      freezeClock();
      h.socket().drop();
      await vi.advanceTimersByTimeAsync(500 + 5_000);
      expect(h.sockets[1]?.closed).toBeGreaterThan(0);
      await vi.advanceTimersByTimeAsync(1_500);
      expect(h.sockets).toHaveLength(3);
      expect(h.statuses.at(-1)).toBe('listening');
    });

    it('stop while waiting to reconnect makes no further attempt', async () => {
      const h = reconnecting();
      await h.session.start(startOptions);
      freezeClock();
      h.socket().drop();
      h.session.stop();
      await vi.advanceTimersByTimeAsync(10_000);
      expect(h.sockets).toHaveLength(1);
      expect(h.statuses.at(-1)).toBe('idle');
    });

    it('the watchdog reconnects when an ended turn gets no server frame for 15 s', async () => {
      const h = reconnecting();
      // Before start: the watchdog's interval is created there, and a real
      // timer would never fire under the fake clock.
      freezeClock();
      await h.session.start(startOptions);
      h.talk();
      h.socket().emit(readyEvent('s1'));
      h.hush();
      const first = h.socket();

      await vi.advanceTimersByTimeAsync(14_000);
      expect(h.sockets).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(3_000);

      expect(h.sockets).toHaveLength(2);
      expect(first.closed).toBeGreaterThan(0);
      expect(reportsOn(h.socket())).toEqual([
        expect.objectContaining({ cause: 'watchdog', resubmittedTurns: 1 }),
      ]);
    });

    it('the watchdog does not trip while only listening', async () => {
      const h = reconnecting();
      // Before start: the watchdog's interval is created there, and a real
      // timer would never fire under the fake clock.
      freezeClock();
      await h.session.start(startOptions);
      await vi.advanceTimersByTimeAsync(60_000);
      expect(h.sockets).toHaveLength(1);
    });

    it('speech while reconnecting keeps the status at reconnecting', async () => {
      const h = reconnecting();
      await h.session.start(startOptions);
      freezeClock();
      h.socket().drop();
      h.talk();
      expect(h.statuses.at(-1)).toBe('reconnecting');
      await vi.advanceTimersByTimeAsync(500);
      expect(h.statuses.at(-1)).toBe('listening');
    });

    it('a recovered drop leaves no error banner, though the browser reported an error first', async () => {
      const h = reconnecting();
      await h.session.start(startOptions);
      freezeClock();
      h.socket().error();
      h.socket().drop();
      await vi.advanceTimersByTimeAsync(500);
      expect(h.errors.filter(Boolean)).toEqual([]);
      expect(h.session.isRunning).toBe(true);
    });

    it('a credentials close (1008) ends the conversation rather than reconnecting', async () => {
      const h = reconnecting();
      await h.session.start(startOptions);
      freezeClock();
      h.socket().drop(1008, 'Credentials changed');
      await vi.advanceTimersByTimeAsync(10_000);
      expect(h.sockets).toHaveLength(1);
      expect(h.statuses.at(-1)).toBe('idle');
    });

    it('an outage close (1013) from the server reconnects rather than ending', async () => {
      // The server closes 1013 when it could not check the token (identity or
      // its database down), not because the token is bad; only 1008 is final.
      const h = reconnecting();
      await h.session.start(startOptions);
      freezeClock();
      h.socket().drop(1013, 'Try again later');
      await vi.advanceTimersByTimeAsync(500);
      expect(h.sockets).toHaveLength(2);
      expect(h.statuses.at(-1)).toBe('listening');
    });

    it('finish during reconnecting stops', async () => {
      const h = reconnecting();
      await h.session.start(startOptions);
      freezeClock();
      h.socket().drop();
      h.session.finish();

      expect(h.statuses.at(-1)).toBe('idle');
      await vi.advanceTimersByTimeAsync(10_000);
      expect(h.sockets).toHaveLength(1);
    });
  });

  describe('server events', () => {
    it('forwards every event to the listener that owns the transcript', async () => {
      const h = harness();
      await h.session.start(startOptions);

      const segment: TranscriptSegment = {
        id: 'seg-1',
        sessionId: 's1',
        speakerRole: 'speaker_a',
        sourceLanguages: ['vi'],
        translations: { en: 'hello' },
        sourceText: 'xin chào',
        audioUrl: null,
        createdAt: new Date().toISOString(),
      };
      const event: ServerEvent = {
        type: 'server.transcript.final',
        sessionId: 's1',
        segment,
      };
      h.socket().emit(event);

      expect(h.listeners.onServerEvent).toHaveBeenCalledWith(event);
    });

    it('surfaces a server error message', async () => {
      const h = harness();
      await h.session.start(startOptions);

      h.socket().emit({
        type: 'server.error',
        code: 'turn_failed',
        message: 'No speech detected',
      });

      expect(h.errors).toContain('No speech detected');
      expect(h.causes.at(-1)).toEqual({ source: 'server', code: 'turn_failed' });
    });

    it('surfaces a language_unavailable refusal as the server wrote it, not as a code', async () => {
      // The listener gets exactly `event.message`, never `${code}: ${message}` —
      // a reader must not see "language_unavailable: ..." on screen for a
      // sentence the server already wrote to be read on its own.
      const h = harness();
      await h.session.start(startOptions);

      h.socket().emit({
        type: 'server.error',
        code: 'language_unavailable',
        message: 'This server cannot speak en right now',
      });

      expect(h.errors).toContain('This server cannot speak en right now');
      expect(h.errors.some((message) => message?.includes('language_unavailable'))).toBe(false);
    });
  });

  describe('an injected playback sink', () => {
    it('receives the turn audio instead of the loudspeakers', async () => {
      let sink: RecordingSink | undefined;
      const h = harness({ sink: (s) => (sink = s) });
      await h.session.start(startOptions);

      openTurnAndPlay(h);

      expect(sink!.enqueued).toHaveLength(1);
      expect(sink!.enqueued[0]!.sampleRate).toBe(24000);
      // The default queue schedules a buffer source per chunk on the context;
      // an injected sink means none was ever created.
      expect(h.context.sources).toHaveLength(0);
    });

    it('drives the re-arm through the sink’s own drain report', async () => {
      // The whole point of passing `onTurnDrained` in: a sink somewhere else
      // cannot be observed on this machine's audio clock, so its report is the
      // only thing that can retire the turn. Without the wiring, the microphone
      // stays shut for the rest of the conversation.
      let sink: RecordingSink | undefined;
      const h = harness({ sink: (s) => (sink = s) });
      await h.session.start(startOptions);
      openTurnAndPlay(h);
      h.socket().emit(endedEvent());
      h.statuses.length = 0;
      h.listeners.onMuted.mockClear();

      sink!.drain(sink!.onlyTurnKey);

      expect(h.statuses).toEqual(['listening']);
      expect(h.listeners.onMuted).toHaveBeenCalledWith(false);
    });

    it('is stopped when the run tears down', async () => {
      let sink: RecordingSink | undefined;
      const h = harness({ sink: (s) => (sink = s) });
      await h.session.start(startOptions);
      openTurnAndPlay(h);

      h.session.stop();

      expect(sink!.isPlaying).toBe(false);
    });
  });

  describe('what the microphone gate is keyed on', () => {
    /**
     * The signal has to be "audio is audible now", not "a turn exists".
     *
     * `OrderedPlayback.isBusy` — what `onPlaybackBusy` carries — is true from the
     * moment a turn OPENS, which is when someone starts talking, and stays true
     * until it has both closed server-side and drained. Wire the gate to that and
     * the microphone is shut for as long as any turn is in flight; with three of
     * them it never reopens, and in a quiet room every test still passes.
     */
    it('keeps capturing while turns are in flight but nothing is sounding', async () => {
      let sink: RecordingSink | undefined;
      const h = harness({
        runtime: { continuous: true, maxInFlight: 3 },
        sink: (s) => {
          sink = s;
        },
      });
      await h.session.start(startOptions);

      // Three turns opened and never answered: `isBusy` is true throughout,
      // `isPlaying` is false because no audio ever arrived.
      for (let i = 0; i < 3; i += 1) {
        h.talk();
        h.hush();
      }

      expect(sink!.isPlaying).toBe(false);
      const starts = h.socket().sent.filter((event) => event.type === 'client.session.start');
      expect(starts.length).toBe(3);
    });

    /**
     * `continuous` and `maxInFlight` are not two free settings.
     *
     * `armNextTurn()` is the only exit from `awaiting-result` and is only ever
     * called on the single-turn path, so this combination used to park the
     * microphone there with nobody to release it — dead for the rest of the
     * conversation, reporting nothing.
     */
    it('will not run several turns in flight without continuous capture', async () => {
      const h = harness({ runtime: { continuous: false, maxInFlight: 3 } });
      await h.session.start(startOptions);

      h.talk();
      h.hush(); // turn one ends
      h.talk();
      h.hush(); // and the microphone must still be listening for turn two

      const starts = h.socket().sent.filter((event) => event.type === 'client.session.start');
      expect(starts.length).toBe(2);
    });
  });

  describe('who owns the echo measurement', () => {
    /**
     * A caller whose echo appears somewhere the pump's microphone is not.
     *
     * The extension is that caller: its pump is fed the CAPTURED TAB — the other
     * participants — while the translation plays through an offscreen document.
     * Counting what the pump hears during playback would file every remote
     * speaker talking over our audio into `echoEvents` as echo, in an app where
     * the digital loop cannot exist by construction and a dedicated microphone
     * already produces that number.
     */
    it('leaves echo counting to the caller that owns it', async () => {
      let sink: RecordingSink | undefined;
      const h = harness({
        runtime: {
          continuous: true,
          fullDuplex: true,
          maxInFlight: 3,
          ownsEchoMeasurement: true,
        },
        sink: (s) => {
          sink = s;
        },
      });
      await h.session.start(startOptions);
      openTurnAndPlay(h);
      expect(sink!.isPlaying).toBe(true);

      h.talk(); // the meeting carries on while our translation plays

      expect(h.listeners.onEchoHeard).not.toHaveBeenCalled();
    });

    it('counts it in the pump when nobody else does', async () => {
      let sink: RecordingSink | undefined;
      const h = harness({
        runtime: { continuous: true, fullDuplex: true, maxInFlight: 3 },
        sink: (s) => {
          sink = s;
        },
      });
      await h.session.start(startOptions);
      openTurnAndPlay(h);
      expect(sink!.isPlaying).toBe(true);

      h.talk();

      expect(h.listeners.onEchoHeard).toHaveBeenCalled();
    });
  });

  describe('teardown of a context this session does not own', () => {
    // Disconnecting the worklet severs its outputs only. The microphone edge
    // feeding it is what keeps it running — and posting a block every ~21ms —
    // for as long as the context lives, which with `ownsAudioResources: false`
    // is longer than the session.
    it('cuts the microphone edge into the worklet', async () => {
      const h = harness();
      await h.session.start(startOptions);

      h.session.stop();

      expect(h.context.disconnectedSources).toBe(1);
    });
  });

  describe('the language mode the server runs', () => {
    it('reports the mode each turn was opened in, with the reason it fell short', async () => {
      const h = harness();
      await h.session.start(startOptions);
      h.socket().emit({
        type: 'server.session.ready',
        sessionId: 's1',
        mode: 'declared',
        modeReason: 'lid_capacity',
      });
      h.socket().emit({ type: 'server.session.ready', sessionId: 's2', mode: 'two-way' });
      expect(h.listeners.onLanguageMode.mock.calls).toEqual([
        ['declared', 'lid_capacity'],
        ['two-way', undefined],
      ]);
    });

    it('reads a server that sends no mode as running declared', async () => {
      const h = harness();
      await h.session.start(startOptions);
      h.socket().emit(readyEvent('s1'));
      expect(h.listeners.onLanguageMode).toHaveBeenCalledWith('declared', undefined);
    });

    it('hands a server error its code and detail beside the message', async () => {
      const h = harness();
      await h.session.start(startOptions);
      h.socket().emit({
        type: 'server.error',
        code: 'language_unavailable',
        message: 'Language detection is unavailable',
        detail: 'language_detection',
      });
      expect(h.listeners.onError).toHaveBeenLastCalledWith('Language detection is unavailable', {
        source: 'server',
        code: 'language_unavailable',
        detail: 'language_detection',
      });
    });
  });

  describe('turns voiced in several languages', () => {
    it('hands each frame its language, for the head turn and for one held behind it', async () => {
      let sink: RecordingSink | undefined;
      const h = harness({
        runtime: { continuous: true, maxInFlight: 3 },
        sink: (s) => {
          sink = s;
        },
      });
      await h.session.start(startOptions);
      h.talk();
      h.hush();
      h.talk();
      h.hush();
      const [t1, t2] = h
        .socket()
        .sent.filter((e) => e.type === 'client.session.start')
        .map((e) => e.turnId);
      h.socket().emit({ ...readyEvent('s1'), turnId: t1 } as ServerEvent);
      h.socket().emit({ ...readyEvent('s2'), turnId: t2 } as ServerEvent);

      // The second turn answers first, so its frame is held behind the head.
      h.socket().emit({ ...audioFrameEvent('s2'), lang: 'zh' } as ServerEvent);
      h.socket().emit({ ...audioFrameEvent('s1'), lang: 'en' } as ServerEvent);
      h.socket().emit(endedEvent('s1'));
      sink!.drain(t1!);

      expect(sink!.enqueued.map(({ turnKey, lang }) => ({ turnKey, lang }))).toEqual([
        { turnKey: t1, lang: 'en' },
        { turnKey: t2, lang: 'zh' },
      ]);
    });
  });

  describe('reconfigure', () => {
    it('opens the next turn with the new settings', async () => {
      const h = harness({ runtime: { continuous: true, maxInFlight: 3 } });
      await h.session.start(startOptions);

      h.session.reconfigure({ ...startOptions, alsoTranslateInto: ['zh'] });
      h.talk();

      const start = h.socket().sent.find((e) => e.type === 'client.session.start');
      expect(start?.options?.alsoTranslateInto).toEqual(['zh']);
    });

    it('is not overwritten by a start still awaiting its socket', async () => {
      let connect: () => void = () => {};
      const h = harness({
        runtime: { continuous: true, maxInFlight: 3 },
        createSocket: (handlers) => {
          const socket = new FakeTranslateSocket(handlers);
          socket.connect = () =>
            new Promise<void>((resolve) => {
              connect = resolve;
            });
          return socket;
        },
      });
      const started = h.session.start(startOptions);
      await flushMicrotasks();

      h.session.reconfigure({ ...startOptions, alsoTranslateInto: ['zh'] });
      connect();
      await started;
      h.talk();

      const start = h.socket().sent.find((e) => e.type === 'client.session.start');
      expect(start?.options?.alsoTranslateInto).toEqual(['zh']);
    });
  });
});

describe('ConversationSession credits', () => {
  const credit = (code: string, turnId?: string): ServerEvent => ({
    type: 'server.error',
    code,
    message: `server says ${code}`,
    remainingCreditSeconds: 0,
    ...(turnId === undefined ? {} : { turnId }),
  });

  it.each(['credits_exhausted', 'credits_unavailable'])(
    'reports %s with its code, then ends the conversation once',
    async (code) => {
      const h = harness();
      await h.session.start(startOptions);

      h.socket().emit(credit(code));
      // Nothing was in flight, so the graceful stop completes at once.
      await flushMicrotasks();

      expect(h.listeners.onError).toHaveBeenCalledWith(`server says ${code}`, {
        source: 'server',
        code,
        remainingCreditSeconds: 0,
      });
      expect(h.listeners.onStopped).toHaveBeenCalledTimes(1);
      expect(h.session.isRunning).toBe(false);
    },
  );

  it('lets the turn in flight finish before it stops, rather than cutting it', async () => {
    const h = harness();
    await h.session.start(startOptions);
    openTurnAndPlay(h);

    h.socket().emit(credit('credits_exhausted'));
    await flushMicrotasks();

    // The microphone is off, and the run waits for the turn it already sent.
    expect(h.statuses.at(-1)).toBe('finishing');
    expect(h.listeners.onStopped).not.toHaveBeenCalled();
    // A second notice does not cut the drain short.
    h.socket().emit(credit('credits_exhausted'));
    expect(h.listeners.onStopped).not.toHaveBeenCalled();
    expect(h.socket().closed).toBe(0);
  });

  it('keeps running and retries the turn when the start is refused as too_many_turns', async () => {
    // What the server answers when too many of the account's starts are
    // already waiting on the ledger: transient, so the run must survive it.
    vi.useFakeTimers();
    const h = harness();
    await h.session.start(startOptions);
    h.talk();
    const turnId = h.socket().sent.find((e) => e.type === 'client.session.start')?.turnId;
    expect(turnId).toBeDefined();

    h.socket().emit({
      type: 'server.error',
      code: 'too_many_turns',
      message: 'Too many turns are starting at once; try again in a moment',
      turnId,
    });
    await vi.advanceTimersByTimeAsync(1_000);
    vi.useRealTimers();

    expect(h.session.isRunning).toBe(true);
    expect(h.listeners.onStopped).not.toHaveBeenCalled();
    const retried = h
      .socket()
      .sent.filter((e) => e.type === 'client.session.start' && e.turnId === turnId);
    expect(retried.length).toBeGreaterThanOrEqual(2);
  });

  it('keeps running after a credits_low notice', async () => {
    const h = harness();
    await h.session.start(startOptions);

    h.socket().emit({
      type: 'server.error',
      code: 'credits_low',
      message: 'Your credits are running low',
      remainingCreditSeconds: 90,
    });
    await flushMicrotasks();

    expect(h.listeners.onError).toHaveBeenCalledWith('Your credits are running low', {
      source: 'server',
      code: 'credits_low',
      remainingCreditSeconds: 90,
    });
    expect(h.session.isRunning).toBe(true);
    expect(h.listeners.onStopped).not.toHaveBeenCalled();
  });

  it('sends the conversation id on every turn start when the caller supplies one', async () => {
    const h = harness({ runtime: { conversationId: 'conv-1' } });
    await h.session.start(startOptions);
    h.talk();
    h.hush();

    const starts = h.socket().sent.filter((e) => e.type === 'client.session.start');
    expect(starts).toHaveLength(1);
    expect(starts[0]!.options).toMatchObject({ ...startOptions, conversationId: 'conv-1' });
  });

  it('sends no conversation id when the caller has none', async () => {
    const h = harness();
    await h.session.start(startOptions);
    h.talk();
    h.hush();

    const start = h.socket().sent.find((e) => e.type === 'client.session.start');
    expect(start!.options).not.toHaveProperty('conversationId');
  });
});
