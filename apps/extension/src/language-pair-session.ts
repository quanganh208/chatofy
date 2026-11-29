import {
  ConversationSession,
  PcmPlaybackQueue,
  TranslateSocket,
  translateSocketUrl,
  type PlaybackSink,
  type TurnKeyedAction,
} from '@chatofy/realtime-client';
import type { SessionLanguagePair } from '@chatofy/types';
import { CreditContext } from './credits';
import { sessionFailureMessage } from './reader-facing-error';
import type { LegRunner } from './meeting-capture';
import type { CaptureSettings } from './messages';
import { SoundingSink } from './sounding-sink';
import { VolumeScaledSink } from './volume-scaled-sink';

/**
 * One leg of the conversation: an input stream, a socket, and a place to
 * put the translated audio.
 *
 * Extracted so the two legs cannot drift. They differ in four things —
 * where the audio comes from, which way it is translated, how many turns they
 * keep open, and where the result goes — and everything else about them, which
 * is the entire turn-taking configuration, has to stay identical. Two call sites
 * building this by hand is how one of them quietly loses `continuous` or gets a
 * different utterance ceiling.
 */

/** Length ceiling for one turn. Provisional; phase 3's measurements settle it. */
const MAX_UTTERANCE_MS = 8000;

/**
 * Ramp constant for a volume change, as web's playback gain uses: short enough
 * to follow a slider, long enough that a step is not a click.
 */
const VOLUME_RAMP_S = 0.01;

export interface LanguagePairSessionDeps {
  /** Shared by both legs and by the echo monitor. Owned by the caller. */
  context: AudioContext;
  workletUrl: string;
  settings: CaptureSettings;
  /**
   * The access token this capture authenticates with.
   *
   * Carried beside the settings rather than inside them: `CaptureSettings` is
   * what `saveSettings` persists and what the popup edits, and a credential
   * belongs in neither. It is read from `chrome.storage` by whoever starts a
   * capture and handed down from there.
   */
  accessToken: string;
  /** The languages this leg translates from and into. */
  languagePair: SessionLanguagePair;
  /** What this leg listens to: the captured tab, or the gated microphone. */
  input: MediaStream;
  /** Turns this leg keeps open at the server. */
  maxInFlight: number;
  /** This leg's playback volume, 0..1, until {@link LegRunner.setVolume} moves it. */
  volume: number;
  /**
   * Where the translated audio goes. Omitted means this machine's loudspeakers.
   *
   * The outbound leg passes one that ships samples into the meeting page
   * when that page can carry them. It still needs the sounding report the plain
   * queue does not give, which is why the wrapper below applies either way.
   */
  createSink?: (onTurnDrained: (turnKey: string) => void) => PlaybackSink;
  /**
   * Something the transcript should fold in. Typed as the transcript's own
   * action, which every `ServerEvent` is, so the caller forwards it unchanged.
   */
  onServerEvent: (event: TurnKeyedAction) => void;
  /** Cleared when a run starts over. */
  onReset: () => void;
  onTurnAbandoned: (sessionId: string | null) => void;
  /** A failure belonging to THIS leg. `undefined` clears it. */
  onError: (message: string | undefined) => void;
  /**
   * Turns queued or waiting, from `OrderedPlayback.isBusy`.
   *
   * This is the ducking signal, and only that. It goes true when a turn OPENS,
   * so anything that must track audible sound has to use {@link onSounding}.
   */
  onBusy: (busy: boolean) => void;
  /** Audio for some turn is queued or playing right now. The gating signal. */
  onSounding: (sounding: boolean) => void;
  /** This leg has ended, including when it ended itself. */
  onStopped: () => void;
  onLog: (message: string) => void;
}

/**
 * Build one leg's session. The caller starts it.
 *
 * The runtime options are the whole reason the extension can do this at all:
 *
 *   fullDuplex   — safe here, unlike on a shared phone. Playback happens outside
 *                  the captured tab's graph, so translated audio cannot be
 *                  re-captured. The loop is gone structurally.
 *   continuous   — capture never stops, so a turn ending returns straight to
 *                  listening instead of waiting to be re-armed.
 *   maxUtterance — someone in a meeting will not leave a 500ms silence for tens
 *                  of seconds, so length is what has to end a turn.
 */
export function createLanguagePairSession(deps: LanguagePairSessionDeps): LegRunner {
  // Per leg, like the session: each leg's socket meters and warns on its own.
  const credits = new CreditContext();
  let volume = deps.volume;
  // Built once, on the first local sink, and reused by every run after a
  // reconnect: one gain per leg rather than one per run left connected to the
  // speakers with nothing feeding it.
  let gain: GainNode | null = null;
  const session = new ConversationSession(
    {
      // Already open, and owned by the caller: this is either the captured tab
      // or the gated microphone, and neither is this session's to acquire.
      openMicrophone: () => Promise.resolve(deps.input),
      createAudioContext: () => deps.context,
      createWorkletNode: (ctx) => new AudioWorkletNode(ctx, 'mic-capture-processor'),
      createSocket: (handlers) =>
        new TranslateSocket(
          translateSocketUrl(deps.settings.apiBaseUrl),
          handlers,
          deps.accessToken,
        ),
      createPlaybackSink: (context, onTurnDrained) => {
        if (deps.createSink) {
          // Audio that plays in the meeting page finishes on a clock rather than
          // on a callback, so the wrapper polls rather than being told — and the
          // sink itself has to drive the ordering layer, because nothing else on
          // this path ever will.
          //
          // No gain node on this path: the samples leave this document. The
          // level the meeting hears is set on the samples themselves, from this
          // leg's own volume (`volume-scaled-sink.ts`).
          return new SoundingSink(
            new VolumeScaledSink(deps.createSink(onTurnDrained), () => volume),
            deps.onSounding,
          );
        }
        // Between the queue and the speakers, never inside the queue: the queue
        // is the playback layer, and the level is the listener's alone.
        if (!gain) {
          gain = context.createGain();
          gain.gain.value = volume;
          gain.connect(context.destination);
        }
        // The local queue announces its own drains, and the ordering layer has
        // to hear about them before the wrapper reports the flip. A holder,
        // because the queue is built before the wrapper and has to reach it
        // afterwards.
        const wrapper: { current?: SoundingSink } = {};
        const queue = new PcmPlaybackQueue(
          context,
          (turnKey) => {
            onTurnDrained(turnKey);
            wrapper.current?.sync();
          },
          gain,
        );
        wrapper.current = new SoundingSink(queue, deps.onSounding);
        return wrapper.current;
      },
      workletUrl: deps.workletUrl,
      // The caller owns the context and the input stream, not this session. A
      // session that closed those on teardown would, on something as ordinary as
      // the API restarting mid-call, silence the meeting permanently: the tab is
      // already muted by `tabCapture`, and the graph replaying it lives in that
      // same context. It would also take the OTHER leg down with it.
      ownsAudioResources: false,
    },
    {
      // Deliberately not routed to the status push. `onStatus` fires on every
      // audio frame — several times a second per turn — and each push costs an
      // IPC round trip and a `chrome.tabs.query` behind the menu title. Worse, a
      // status carrying no error clears the error banner, so a real failure
      // would be wiped within 200ms by the healthy leg.
      onStatus: () => {},
      onLevel: () => {},
      onMuted: () => {},
      // Every failure in the reader's words, chosen by its code: the message
      // beside it is English for logs. The credit codes are worded with what this
      // leg knows; a low balance is a notice — the session keeps running — and its
      // sentence says so where the popup shows it.
      onError: (message, cause) =>
        deps.onError(message === null ? undefined : sessionFailureMessage(cause, credits)),
      onEchoHeard: () => {},
      onPlaybackBusy: deps.onBusy,
      onServerEvent: (event) => {
        credits.observe(event);
        deps.onServerEvent(event);
      },
      onReset: () => {
        credits.reset();
        deps.onReset();
      },
      onTurnAbandoned: (sessionId) => deps.onTurnAbandoned(sessionId),
      onLog: deps.onLog,
      onStopped: deps.onStopped,
    },
    () => ({
      fullDuplex: true,
      continuous: true,
      maxUtteranceMs: MAX_UTTERANCE_MS,
      maxInFlight: deps.maxInFlight,
      reportMetrics: deps.settings.reportMetrics,
      // `echo-monitor.ts` owns this measurement here, and it has to: the pump is
      // fed the captured tab, so what it hears during playback is the other
      // participants talking, not our loudspeaker coming back. Counting that
      // would file remote speech into `echoEvents` as if it were echo — into the
      // same per-turn field the real detector writes.
      ownsEchoMeasurement: true,
    }),
  );

  return {
    start: (options) => session.start(options),
    stop: () => session.stop(),
    noteEchoHeard: () => session.noteEchoHeard(),
    reconfigure: (options) => session.reconfigure(options),
    setVolume: (next) => {
      volume = next;
      // A closed context refuses scheduling; the leg is over by then anyway.
      if (!gain || deps.context.state === 'closed') return;
      gain.gain.setTargetAtTime(next, deps.context.currentTime, VOLUME_RAMP_S);
    },
  };
}
