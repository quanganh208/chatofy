import type {
  MicProcessing,
  SessionLanguagePair,
  SessionOptions,
  TranslationHints,
} from '@chatofy/types';
import type { PlaybackSink } from '@chatofy/realtime-client';
import type { LanguagePairSessionDeps } from './language-pair-session';
import { DuckController } from './duck-controller';
import type { EchoMonitorDeps } from './echo-monitor';
import { MeetingTranscript } from './meeting-transcript';
import { outboundPairOf } from './outbound-language-pair';
import type { GatedMicrophone } from './outbound-mic';
import type { VoiceHold } from './outbound-voice-lease';
import type { TabAudioSource } from './tab-audio-source';
import type {
  CaptureSettings,
  CaptureStatus,
  CaptureVoice,
  LanguageMismatchHint,
  OutboundState,
  TranscriptLine,
} from './messages';
import { t } from './i18n';
import { ReaderFacingError, readerMessage } from './reader-facing-error';

/**
 * Both legs of one meeting: what to open, what to release, and in which
 * order.
 *
 * Kept apart from the offscreen entrypoint so the ORDER can be tested. Everything
 * that matters here is a sequencing decision — the meeting must be audible before
 * anything waits on a human, a microphone the user refuses must not cost them the
 * leg that already works, and a teardown that re-enters itself must stop.
 * None of those are observable from the outside once they are wired into
 * `chrome.runtime` listeners and browser globals, and all three were wrong in the
 * first draft.
 *
 * The browser lives entirely in {@link MeetingCaptureDeps}. What is left is the
 * sequencing, which is the part that has been getting this wrong.
 */

/**
 * Turns each leg keeps open at the server.
 *
 * The inbound three is what continuous capture needs at an ~8s forced cut and a
 * p95 near 2s. The outbound two is provisional and deliberately smaller: both
 * legs share one process-wide ceiling of six, and the sidecars lock per
 * ENGINE rather than per process, so a Vietnamese turn and an English turn are
 * genuinely concurrent inferences rather than two entries in one queue. Phase 3
 * measures what the pair actually costs; until then this leaves headroom instead
 * of claiming there is none.
 */
const MAX_IN_FLIGHT_INBOUND = 3;
const MAX_IN_FLIGHT_OUTBOUND = 2;

/** How one leg's translation is spoken, in the session's own option names. */
export type LegVoiceOptions = Pick<
  SessionOptions,
  'voiceGender' | 'voiceOutput' | 'speed' | 'voice'
>;

/**
 * A resolved voice as start options. `voice` is left out when no token is
 * chosen, so the server picks the gender's default rather than reading an
 * empty token.
 */
export function legVoiceOptions(
  voice: Omit<CaptureVoice, 'speak' | 'volume'>,
  speak: boolean,
): LegVoiceOptions {
  const options: LegVoiceOptions = {
    voiceGender: voice.gender,
    voiceOutput: speak,
    speed: voice.speed,
  };
  if (voice.voice !== undefined) options.voice = voice.voice;
  return options;
}

/** Everything one leg's turns open with. */
export type LegStartOptions = LegVoiceOptions & {
  languagePair: SessionLanguagePair;
  /**
   * The chosen AI Context, resolved once per capture and handed to both
   * legs unchanged. Optional: a capture with no context chosen sends none.
   */
  hints?: TranslationHints;
  /**
   * Ask to be told when the audio seems to be in the pair's other language.
   * The meeting's leg only: the user picked the pair for the OTHER people's
   * speech, and that is the choice a wrong pick hides in. Their own leg runs
   * on what they said they speak, so a hint there is not one to act on.
   */
  languageMismatchHint?: boolean;
};

/** All this class needs from a running conversation. */
export interface LegRunner {
  start(options: LegStartOptions): Promise<void>;
  /**
   * Replace what the NEXT turn opens with, without a restart. Whole options,
   * not a patch: the session keeps exactly what it is given.
   */
  reconfigure(options: LegStartOptions): void;
  /** Move this leg's playback level now, mid-turn included. 0..1. */
  setVolume(volume: number): void;
  stop(): void;
  noteEchoHeard(): void;
}

/** All this class needs from the echo measurement. */
export interface EchoRunner {
  start(): Promise<void>;
  stop(): void;
  readonly echoEvents: number;
}

export interface MeetingCaptureDeps {
  createContext: () => AudioContext;
  openTab: (context: AudioContext, streamId: string) => Promise<TabAudioSource>;
  openMicrophone: (context: AudioContext, audio: MicProcessing) => Promise<GatedMicrophone>;
  createEcho: (deps: EchoMonitorDeps) => EchoRunner;
  createSession: (deps: LanguagePairSessionDeps) => LegRunner;
  /**
   * The access token both legs authenticate with.
   *
   * Read at the start of every capture rather than held, because a token can be
   * cleared from the popup between meetings and a stale copy would fail at the
   * WebSocket upgrade with nothing on screen explaining why.
   */
  loadAccessToken: () => Promise<string | null>;
  /**
   * Resolve the chosen AI Context's hints for this capture.
   *
   * Optional, so a build that does not wire this in still type-checks: an
   * absent loader resolves no hints, which is exactly what a capture did before
   * this feature existed. Read once per {@link begin}, never per leg —
   * the same resolved value reaches both `inbound.start` and `outbound.start`,
   * which is the whole point: one settings object, two concurrent sessions,
   * reversed language pairs, one dictionary that is correct in both because its
   * entries are keyed by language rather than by role.
   *
   * A failure must never throw out of here. It has nothing to do with whether a
   * meeting can be translated, and the only thing worse than a missing context
   * is a meeting that refuses to start because a preference could not be
   * fetched.
   */
  loadContextHints?: (settings: CaptureSettings) => Promise<TranslationHints | undefined>;
  /**
   * Where the user's translated speech goes when the meeting page can carry it.
   *
   * Absent, or a page without the patch, and the outbound leg monitors
   * through this machine's speakers instead — which is a different thing, and is
   * named differently everywhere the user can see it.
   */
  createPageSink?: (onTurnDrained: (turnKey: string) => void) => PlaybackSink;
  /**
   * Hold the user's own voice out of the meeting while their translation is what
   * the other participants hear.
   *
   * Separate from {@link createPageSink} because it outlives every turn: the
   * voice is held for the whole session, and the hold has to be renewed rather
   * than set, so a document that dies gives the microphone back.
   */
  holdOutboundVoice?: VoiceHold;
  workletUrl: string;
  onStatus: (status: CaptureStatus) => void;
  onTranscript: (lines: TranscriptLine[]) => void;
  /**
   * The meeting's leg was told its audio seems to be in the pair's other
   * language. Passed on as a hint for the reader; nothing here changes the pair.
   * Optional, so a build that does not show it still type-checks.
   */
  onLanguageMismatch?: (hint: LanguageMismatchHint) => void;
}

/** What both legs share. Only a full stop may release these. */
interface SharedLive {
  context: AudioContext;
  duck: DuckController;
  echo: EchoRunner;
  tabStream: MediaStream;
  microphone?: GatedMicrophone;
}

type MeetingLeg = 'inbound' | 'outbound';

export class MeetingCapture {
  private shared: SharedLive | null = null;
  private readonly legs: Record<MeetingLeg, LegRunner | null> = {
    inbound: null,
    outbound: null,
  };

  /**
   * Identifies the current {@link begin} run.
   *
   * A stop arriving while a start is parked on the microphone permission prompt —
   * which waits for a human, so seconds, not milliseconds — would otherwise find
   * nothing to tear down and let the start install a live graph behind it: a
   * microphone and a tab capture with no way left to reach them, and Chrome's
   * recording indicator lit over both.
   */
  private generation = 0;

  /**
   * Whether each leg has audio queued or sounding right now.
   *
   * Two fields, not one, and which consumer reads which is a contract rather than
   * a detail:
   *
   *   the microphone gate  ← inbound || outbound, while the outbound leg
   *                          monitors through these same loudspeakers
   *   the echo measurement ← inbound only, so the count keeps meaning "our
   *                          translation came back" and not "the user talked"
   *
   * Ducking reads neither — it follows `OrderedPlayback.isBusy` through
   * {@link busy}, for the reason recorded in `duck-controller.ts`.
   */
  private readonly sounding = { inbound: false, outbound: false };

  /** Turns queued or waiting per leg, from `isBusy`. Ducking's signal. */
  private readonly busy = { inbound: false, outbound: false };

  private readonly errors: { inbound?: string; outbound?: string } = {};

  /**
   * How each leg is spoken right now: the capture's settings at `begin`, then
   * whatever {@link setVoice} last brought. The one source both legs are
   * started from, because a start waits seconds on the tab, the server and the
   * microphone, and a voice chosen inside that wait must not be lost to the
   * snapshot `begin` was handed. Also read by the duck, which must not lower
   * the meeting for a translation that will not be spoken.
   */
  private voices: Pick<CaptureSettings, 'voice' | 'outboundVoice'> | null = null;

  /**
   * What each running leg was started with, so a voice change can hand
   * `reconfigure` whole options with only the voice fields replaced.
   */
  private readonly legStarts: Record<MeetingLeg, LegStartOptions | null> = {
    inbound: null,
    outbound: null,
  };

  private readonly transcript = new MeetingTranscript();

  constructor(private readonly deps: MeetingCaptureDeps) {}

  get isCapturing(): boolean {
    return this.shared !== null;
  }

  /**
   * Whether the meeting client is still transmitting the track it was handed.
   *
   * Starts false and is only ever raised by the page reporting it. Guessing the
   * other way round would mean translating and sending speech during the moment
   * a user muted themselves to say something private.
   */
  private transmitting = false;

  /** Set at capture open: does this tab's page world carry the patch. */
  private sending = false;

  /** Held so a mute can drop audio already on its way to the meeting. */
  private pageSink: PlaybackSink | null = null;

  private outboundState(): OutboundState {
    // Driven by whether the leg is actually running, not by what was
    // decided when capture opened: a session that died would otherwise leave the
    // user believing they are being translated for the rest of the call.
    if (!this.legs.outbound) return 'off';
    if (!this.sending) return 'monitor';
    // Named rather than folded into `sending`: while the client is muted nothing
    // is captured at all, and telling the user their speech is reaching the
    // meeting at that moment is the one lie this state exists to prevent.
    return this.transmitting ? 'sending' : 'muted';
  }

  /**
   * The meeting client muted, or unmuted, the microphone we composed.
   *
   * Muted stops the outbound leg at the source rather than only silencing
   * it downstream: the point is that speech the user believes is private is
   * never captured, never translated, and never leaves this document.
   */
  setTransmitting(transmitting: boolean): void {
    if (this.transmitting === transmitting) return;
    this.transmitting = transmitting;
    this.applyMicrophoneGate();
    // Anything already synthesized is dropped rather than allowed to finish.
    // Closing the gate stops new speech being captured; this stops the sentence
    // that was in flight when the user reached for mute.
    if (!transmitting) this.pageSink?.stop();
    this.reportStatus();
  }

  reportStatus(): void {
    const capturing = this.shared !== null;
    this.deps.onStatus({
      capturing,
      outbound: capturing ? this.outboundState() : 'off',
      errors: { ...this.errors },
      backlogTurns: this.transcript.liveTurns,
      echoEvents: this.shared?.echo.echoEvents ?? 0,
    });
  }

  private publishTranscript(): void {
    // One message for the whole set. A message per line meant ~100 IPC
    // round-trips and ~100 full overlay rebuilds per second with turns emitting
    // partials.
    this.deps.onTranscript(this.transcript.lines());
  }

  /**
   * Keep the microphone shut while any translation is audible — and while the
   * meeting client has muted us, when the translation is going to the meeting.
   *
   * The second condition is the privacy rule. Once the outbound translation is
   * being sent rather than monitored, a muted client means the user expects
   * nothing to leave; capturing anyway would translate it and hand it to the
   * page. While merely monitoring, mute is the meeting's business and not ours.
   */
  private applyMicrophoneGate(): void {
    // The outbound translation only feeds back into this microphone when it
    // plays through these speakers. Once it is going to the meeting instead,
    // gating on it would mute the user for the length of their own translation
    // and halve how often they can speak, for no acoustic reason at all.
    const audible = this.sounding.inbound || (this.sounding.outbound && !this.sending);
    const muted = this.sending && !this.transmitting;
    // Mute applies whatever is playing: speech the user believes is private must
    // never be captured.
    this.shared?.microphone?.setSuppressed(audible || muted);
  }

  async begin(streamId: string, settings: CaptureSettings, patched = false): Promise<void> {
    // Claimed BEFORE the first await, not after. `end()` below suspends, and a
    // stop arriving in that window would bump a generation this run had not taken
    // yet — so the run would then claim a number one higher, match itself, and
    // install a live graph behind a stop that had already happened.
    //
    // This is also why the token read below sits AFTER the claim rather than at
    // the top of the method, where it reads more naturally: it is an await, and
    // an await before this line reopens exactly that window.
    const run = ++this.generation;
    const stale = () => this.generation !== run;
    // Also before the first await, for the same reason: a voice change that
    // lands while this start is waiting replaces it, and must not be overwritten
    // by the older snapshot afterwards.
    this.voices = { voice: settings.voice, outboundVoice: settings.outboundVoice };

    // Before anything is torn down or opened. /ws/translate refuses an
    // unauthenticated upgrade, and discovering that after the meeting has been
    // muted for capture would leave the user with a silent call and a generic
    // connection error.
    const accessToken = await this.deps.loadAccessToken();
    if (!accessToken) {
      throw new ReaderFacingError(t('extension.error.signInFirst'));
    }

    // Resolved once, here, and never again for this run — both legs below
    // are handed the very same object. A per-leg fetch could race and
    // resolve to two different snapshots of the same setting, and there is no
    // per-leg question to ask anyway: one meeting, one chosen context.
    const hints = this.deps.loadContextHints
      ? await this.deps.loadContextHints(settings).catch(() => undefined)
      : undefined;

    await this.end();
    delete this.errors.inbound;
    delete this.errors.outbound;
    this.transcript.clear(settings.languagePair);
    // Sending needs both a page that can carry it and somewhere to send it to.
    this.sending = patched && settings.outbound && this.deps.createPageSink !== undefined;
    // Not yet heard from the page. Until it says otherwise, assume muted.
    this.transmitting = false;

    const context = this.deps.createContext();

    // Held here so the failure path can release what was built before `shared`
    // exists to hold it. After that point teardown is `end()`'s job, and doing it
    // here as well would close the same context twice.
    let tabStream: MediaStream | null = null;

    try {
      // Opened here rather than inside a session, because a session's
      // `openMicrophone` is what feeds the translator and this is the tab. One
      // context for all of it, and this class owns it: sessions are given
      // `ownsAudioResources: false` precisely so neither can close what the
      // meeting's own passthrough depends on.
      const tab = await this.deps.openTab(context, streamId);
      tabStream = tab.stream;

      // Created suspended when there was no user gesture. Left that way,
      // `currentTime` never advances, so nothing scheduled ever plays and no
      // `onended` ever fires — the meeting would be silent and every turn would
      // eventually hit the stall watchdog, which looks identical to a pipeline
      // fault in the logs.
      if (context.state === 'suspended') await context.resume();
      if (stale()) throw new Error('capture was stopped while starting');

      const duck = new DuckController(context);
      // FIRST, before anything that can wait on a human. The captured tab is
      // muted for the user by the act of capturing it, so until this line the
      // meeting is silent — and the microphone permission prompt below can hold
      // for seconds.
      duck.connect(tab.node, context.destination);

      // A holder, because the echo measurement is built before the inbound
      // session and has to reach it afterwards: the count lands on that session's
      // per-turn field, and the monitor needs `isPlaying` at construction.
      const inboundRef: { current: LegRunner | undefined } = { current: undefined };

      const echo = this.buildEchoMonitor(context, inboundRef, settings.micProcessing);

      this.shared = { context, duck, echo, tabStream: tab.stream };

      this.endCaptureIfTabGoesAway(tab.stream);

      const inbound = this.buildLeg('inbound', context, settings, accessToken, tab.stream, duck);
      inboundRef.current = inbound;
      this.legs.inbound = inbound;
      const inboundStart: LegStartOptions = {
        // As chosen, detect included: the meeting's turns are identified one by
        // one at the server.
        languagePair: settings.languagePair,
        // Speak off sends `voiceOutput: false`: the server synthesizes nothing
        // and charges the turn as text only.
        ...legVoiceOptions(this.currentVoices().voice, this.currentVoices().voice.speak),
        hints,
        languageMismatchHint: true,
      };
      this.legStarts.inbound = inboundStart;
      await inbound.start(inboundStart);
      if (stale()) throw new Error('capture was stopped while starting');

      // Only now, with the meeting audible and its leg running. Everything
      // below fails on its own.
      if (settings.outbound) {
        await this.startOutbound(context, settings, accessToken, duck, stale, hints);
      }
      if (stale()) throw new Error('capture was stopped while starting');

      await echo.start();
      this.reportStatus();
    } catch (err) {
      if (this.shared) {
        // The graph is installed, so `end()` is what knows how to take it down.
        await this.end();
      } else {
        tabStream?.getTracks().forEach((track) => track.stop());
        await context.close().catch(() => undefined);
      }
      throw err;
    }
  }

  /**
   * The microphone that hears our own translation come back out of the speakers.
   *
   * Takes a holder rather than the session, because the echo measurement is built
   * before the inbound session and has to reach it afterwards: the count lands on
   * that session's per-turn field, and the monitor needs `isPlaying` at
   * construction.
   */
  private buildEchoMonitor(
    context: AudioContext,
    inboundRef: { current: LegRunner | undefined },
    micProcessing: MicProcessing,
  ): EchoRunner {
    return this.deps.createEcho({
      context,
      micProcessing,
      workletUrl: this.deps.workletUrl,
      // Audible playback, and inbound only. Echo is our own translation coming
      // back, which can only happen while it is actually sounding — `isBusy`
      // would open the window when the remote speaker STARTS talking, counting
      // anything the user said before a single translated sample existed.
      isPlaying: () => this.sounding.inbound,
      onEchoHeard: () => {
        // Routed through the session so it lands on the turn being captured and
        // reaches the metrics row. The pump's own echo gate is unreachable in
        // continuous mode — it only runs while capture is muted, and continuous
        // mode never mutes — so this microphone is the only source of the
        // number.
        //
        // Deliberately does NOT report status: this fires per ~21ms block, and
        // a status push costs an IPC round trip plus a `chrome.tabs.query`
        // behind the menu title. The count rides the next status instead.
        inboundRef.current?.noteEchoHeard();
      },
    });
  }

  /**
   * End the capture when the tab it came from goes away.
   *
   * A captured tab that reloads, navigates or closes ends this track, and nothing
   * else here would notice. The microphone lives in THIS document, not in that
   * tab, so it survives — the outbound leg keeps capturing, translating and
   * publishing transcript while the meeting itself stopped arriving. What the user
   * sees is their own speech appearing on screen, which reads as the feature
   * working, over a capture that is half dead and sending nothing to anyone.
   *
   * Ended rather than repaired: the stream id is single-use and the new document
   * needs its own, minted by the worker from a fresh invocation.
   */
  private endCaptureIfTabGoesAway(stream: MediaStream): void {
    for (const track of stream.getAudioTracks()) {
      track.addEventListener('ended', () => {
        this.errors.inbound = t('extension.error.tabClosed');
        void this.end().then(() => this.reportStatus());
      });
    }
  }

  /** Open the microphone and start translating it. Failure costs only itself. */
  private async startOutbound(
    context: AudioContext,
    settings: CaptureSettings,
    accessToken: string,
    duck: DuckController,
    stale: () => boolean,
    hints: TranslationHints | undefined,
  ): Promise<void> {
    let microphone: GatedMicrophone | null = null;
    try {
      microphone = await this.deps.openMicrophone(context, settings.micProcessing);
      if (stale() || !this.shared) {
        microphone.stop();
        return;
      }
      this.shared.microphone = microphone;
      // Applied immediately, before a single block can be captured. The gate is
      // otherwise only touched by an event, and the first event may be a whole
      // sentence away — during which a client that is muted would have had the
      // user's speech captured and translated anyway.
      this.applyMicrophoneGate();

      const outbound = this.buildLeg(
        'outbound',
        context,
        settings,
        accessToken,
        microphone.stream,
        duck,
      );
      this.legs.outbound = outbound;
      const outboundStart: LegStartOptions = {
        languagePair: outboundPairOf(settings.languagePair),
        // Always spoken: this leg exists to be heard by the meeting.
        ...legVoiceOptions(this.currentVoices().outboundVoice, true),
        // The SAME object `inbound.start` above was given, not a re-fetch and
        // not a re-keyed copy: the glossary's entries are keyed by language, so
        // the one dictionary is already correct read from either leg.
        hints,
      };
      this.legStarts.outbound = outboundStart;
      await outbound.start(outboundStart);
    } catch (err) {
      // The microphone-blocked sentence is ours; anything else the browser threw
      // is English for a developer, and the reader gets the fallback.
      this.errors.outbound = readerMessage(err, 'extension.error.microphoneFailed');
      microphone?.stop();
      if (this.shared) this.shared.microphone = undefined;
      this.endOutbound();
    }
  }

  /** Wire one leg into the shared graph. */
  private buildLeg(
    leg: MeetingLeg,
    context: AudioContext,
    settings: CaptureSettings,
    accessToken: string,
    input: MediaStream,
    duck: DuckController,
  ): LegRunner {
    const inbound = leg === 'inbound';
    return this.deps.createSession({
      context,
      workletUrl: this.deps.workletUrl,
      settings,
      accessToken,
      // The user speaks the language the meeting is being translated INTO.
      languagePair: inbound ? settings.languagePair : outboundPairOf(settings.languagePair),
      input,
      maxInFlight: inbound ? MAX_IN_FLIGHT_INBOUND : MAX_IN_FLIGHT_OUTBOUND,
      // Only the meeting's translation follows the reader's listening volume.
      // The user's own plays at full level, into the meeting or on these
      // speakers: the people in the meeting set how loud they hear it.
      volume: inbound ? this.currentVoices().voice.volume : 1,
      onServerEvent: (event) => {
        if (event.type === 'server.language.mismatch') {
          // Connection-level and about no turn, so not the transcript's. Only
          // the meeting's leg asks for it; one arriving on the user's own leg
          // is not a hint about the choice the reader can fix.
          if (inbound) {
            this.deps.onLanguageMismatch?.({
              detected: event.detected,
              languagePair: event.languagePair,
            });
          }
          return;
        }
        this.transcript.apply(leg, event);
        this.publishTranscript();
      },
      onReset: () => this.transcript.reset(leg),
      onTurnAbandoned: (sessionId) => {
        // A turn refused at the ceiling or dropped at a backlog ceiling produces
        // no `server.session.ended`, so without this its live line would sit on
        // the overlay for the rest of the meeting.
        this.transcript.apply(leg, {
          type: 'transcript.turnAbandoned',
          sessionId: sessionId ?? undefined,
        });
        this.publishTranscript();
      },
      onError: (message) => {
        this.errors[leg] = message;
        this.reportStatus();
      },
      onBusy: (value) => {
        this.busy[leg] = value;
        // Ducking lowers what the USER is listening to. The outbound translation
        // is not for them — it is a monitor of what the other participants will
        // hear — so it never touches the meeting's volume. Nor does a meeting
        // translation that is read but not spoken: `busy` opens with the turn,
        // not with sound, and with speak off no sound ever comes.
        if (inbound && this.inboundSpeaks()) duck.setBusy(value);
      },
      onSounding: (value) => {
        this.sounding[leg] = value;
        this.applyMicrophoneGate();
      },
      // Only the outbound leg can be sent into the meeting, and only when
      // the page can carry it. Everything else plays here.
      createSink:
        !inbound && this.sending && this.deps.createPageSink
          ? (onTurnDrained) => {
              const sink = this.deps.createPageSink!(onTurnDrained);
              this.pageSink = sink;
              // From here the meeting hears the translation instead of the user,
              // not on top of them. Started with the sink because this is the
              // one place that knows the page can actually carry the audio —
              // holding the voice down where it cannot would leave the meeting
              // with neither.
              this.deps.holdOutboundVoice?.hold();
              return sink;
            }
          : undefined,
      onLog: (message) => console.info(`[chatofy] ${leg}: ${message}`),
      onStopped: () => {
        // Asymmetric on purpose. Losing the outbound leg costs the user the
        // ability to be understood; losing the inbound one means the capture is
        // translating nothing at all, so it ends rather than leaving a recording
        // indicator lit over a dead pipeline.
        if (inbound) void this.end();
        else this.endOutbound();
      },
    });
  }

  /** Release one leg's session, and nothing else. */
  private stopLeg(leg: MeetingLeg): void {
    const session = this.legs[leg];
    if (!session) return;
    // Cleared BEFORE stopping: `stop()` fires `onStopped`, which lands back here.
    this.legs[leg] = null;
    this.legStarts[leg] = null;
    session.stop();
    this.sounding[leg] = false;
    this.busy[leg] = false;
    if (leg === 'inbound') this.shared?.duck.setBusy(false);
    // The user gets their own voice back the moment this leg stops, rather
    // than a lease later. Every teardown path runs through here.
    if (leg === 'outbound') {
      this.deps.holdOutboundVoice?.release();
      this.pageSink = null;
    }
    this.applyMicrophoneGate();
  }

  /**
   * End the outbound leg, keeping the meeting's translation running.
   *
   * The transcript is deliberately left alone. A dropped socket is exactly when
   * the user wants to read what was said, and clearing it here would erase the
   * meeting at the moment something went wrong.
   */
  endOutbound(): void {
    const wasRunning = this.legs.outbound !== null || this.shared?.microphone !== undefined;
    this.stopLeg('outbound');
    // Restated outside `stopLeg`, which returns early when there is no
    // session to stop. A start that got as far as the page sink and no further
    // has a voice held down and nothing that would give it back.
    this.deps.holdOutboundVoice?.release();
    if (this.shared) {
      // The microphone belongs to this leg alone; leaving it open would
      // hold Chrome's recording indicator lit for a leg that has stopped.
      this.shared.microphone?.stop();
      this.shared.microphone = undefined;
    }
    if (wasRunning) this.reportStatus();
  }

  /**
   * Release everything.
   *
   * Idempotent, and it has to be: the inbound session's `onStopped` calls this,
   * and this calls that session's `stop()`. Clearing `shared` first is what makes
   * the re-entrant call a no-op instead of a second teardown of the same context.
   */
  async end(): Promise<void> {
    const current = this.shared;
    this.shared = null;

    this.stopLeg('inbound');
    this.stopLeg('outbound');
    // Same backstop as `endOutbound`: a capture torn down before its outbound
    // session existed must still hand the microphone back.
    this.deps.holdOutboundVoice?.release();

    if (!current) return;

    current.echo.stop();
    current.duck.release();
    current.duck.disconnect();
    current.microphone?.stop();
    // This class's to release, because it opened them. Sessions are given
    // `ownsAudioResources: false` so neither can close them out from under the
    // meeting's passthrough on a dropped socket.
    current.tabStream.getTracks().forEach((track) => track.stop());
    await current.context.close().catch(() => undefined);
    this.reportStatus();
  }

  /** The voices a leg starts with. Set by `begin` before anything is built. */
  private currentVoices(): Pick<CaptureSettings, 'voice' | 'outboundVoice'> {
    if (!this.voices) throw new Error('voices read before the capture began');
    return this.voices;
  }

  /** Whether the meeting's translation is spoken in this capture right now. */
  private inboundSpeaks(): boolean {
    return this.voices?.voice.speak ?? true;
  }

  /**
   * The running capture's voices changed: apply them without reopening.
   *
   * Volume moves the meeting translation's gain at once; the user's own leg
   * always plays at full level. Speak, the voice, its gender and speed reach
   * the server from each leg's NEXT turn (`reconfigure`):
   * a turn already open was started with its voice and keeps it. A leg whose
   * turn options did not change — a volume drag — is not reconfigured at all.
   *
   * Turning speak off also lets the meeting back up now, rather than after a
   * turn that will never be spoken; turning it on ducks a turn already queued.
   */
  setVoice(voice: CaptureVoice, outboundVoice: CaptureSettings['outboundVoice']): void {
    const spoke = this.inboundSpeaks();
    // Recorded whatever the state: a start in flight builds its legs from this,
    // and an idle capture's next `begin` replaces it with its own settings.
    this.voices = { voice, outboundVoice };
    if (!this.shared) return;
    this.legs.inbound?.setVolume(voice.volume);
    this.applyLegVoice('inbound', legVoiceOptions(voice, voice.speak));
    this.applyLegVoice('outbound', legVoiceOptions(outboundVoice, true));
    if (voice.speak !== spoke) this.shared.duck.setBusy(voice.speak && this.busy.inbound);
  }

  private applyLegVoice(leg: MeetingLeg, options: LegVoiceOptions): void {
    const session = this.legs[leg];
    const started = this.legStarts[leg];
    if (!session || !started) return;
    const { languagePair, hints, languageMismatchHint } = started;
    // Rebuilt rather than spread over the old options, so a token cleared back
    // to the gender's default is dropped instead of surviving from the start.
    const next: LegStartOptions = { languagePair, ...options };
    if (hints !== undefined) next.hints = hints;
    if (languageMismatchHint !== undefined) next.languageMismatchHint = languageMismatchHint;
    if (sameVoiceOptions(started, next)) return;
    this.legStarts[leg] = next;
    session.reconfigure(next);
  }

  /** A stop that also abandons a start still waiting on the microphone. */
  async stop(): Promise<void> {
    this.generation += 1;
    await this.end();
  }

  /** Record a failure that killed the whole capture. */
  noteStartFailure(message: string): void {
    this.errors.inbound = message;
  }
}

/** Whether two leg options open turns with the same voice. */
function sameVoiceOptions(a: LegVoiceOptions, b: LegVoiceOptions): boolean {
  return (
    a.voiceGender === b.voiceGender &&
    a.voiceOutput === b.voiceOutput &&
    a.speed === b.speed &&
    a.voice === b.voice
  );
}
