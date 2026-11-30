import {
  HttpException,
  Inject,
  Injectable,
  Logger,
  Optional,
  type OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../../../libs/common/config/env.schema';
import {
  costPolicyFromEnv,
  DEFAULT_COST_POLICY,
  type TranslationCostPolicy,
} from '../session/translation-cost-policy';
import {
  AUTO_DETECT,
  IDENTIFIABLE_LANGUAGES,
  pairLanguages,
  type AudioFrame,
  type CataloguedServerError,
  type ClientTurnMetrics,
  type LanguageCode,
  type LanguagePair,
  type LanguageTable,
  type SessionLanguageMode,
  type ServerErrorDetail,
  type SessionOptions,
} from '@chatofy/types';
import {
  acceptRespellings,
  attestedInLetters,
  isWrittenInHan,
  ProviderAbortedError,
  unresolvedSpans,
  keepWhatTheTranslationSpelled,
  type TranscriptCorrection,
  type Respellings,
  type SpeakerEmbeddingResult,
  type TtsAudioStream,
  foreignSpans,
} from '@chatofy/ai-providers';
import {
  EmptyTranscriptException,
  NoSpeechDetectedException,
  BLOCK_RESTORE_BUDGET_MS,
  PipelineTranslatorService,
  settleCorrections,
  SpeechEngineBusyException,
  type SynthesizedSpeech,
  type TranslatedTurnText,
  type TurnLanguageResolver,
} from './pipeline-translator.service';
import {
  TurnMetricsRecorder,
  type FinalSourceDiagnostics,
} from './turn-metrics.recorder';
import type { ScriptRetry } from '../../../../libs/text-translation/foreign-script-retry';
import {
  adoptTranslatedCasing,
  restoreKeepsWords,
  restoreRequestFor,
  typesetTranscript,
} from './display-restore-request';
import { splitIntoClauses } from '../audio/clause-splitter';
import { EventChannel, type TurnRef } from '../session/event-channel';
import { pushSynthesizedWav } from '../session/outbound-audio-framer';
import { deliverStreamedSpeech } from '../session/streamed-speech-delivery';
import { speakEveryLanguage } from '../session/multi-language-speech';
import { TurnSession } from '../session/turn-session';
import type { TurnAudio } from '../session/turn-audio';
import {
  findSplitCandidate,
  planSpeakerSplit,
  type SplitCandidate,
} from '../session/speaker-change-split';
import {
  translateSplitTurn,
  type SplitTurn,
  type TranslatedPiece,
} from './speaker-split-turn';
import { TranslationBudget } from '../audio/translation-budget';
import { SessionRegistry } from '../session/session-registry';
import {
  ConversationContext,
  mergeHotwords,
  type RecalledUtterance,
} from '../session/conversation-context';
import { LidAdmission } from '../session/lid-admission';
import {
  LanguageMismatchWatch,
  MISMATCH_MIN_SPEECH_MS,
  watchedPair,
} from '../session/language-mismatch-watch';
import {
  SourcePrior,
  TurnLanguageDecision,
  type HeardLanguage,
} from '../session/turn-language-decision';
import {
  FinishedSegments,
  SEAM_REPAIR_LANGUAGES,
  type BlockSeam,
  type SegmentBlock,
} from '../session/finished-segments';
import { encodePcm16Wav } from '../audio/wav-codec';
import { BlockRetranslator } from '../session/block-retranslator';
import { TurnPolisher } from '../session/turn-polisher';
import {
  admitLanguageMode,
  SpeechLanguageSupport,
} from '../providers/speech-language-support';
import {
  LANGUAGE_IDENTIFIER,
  type LanguageIdentifier,
} from '../session/language-identifier';
import {
  planDetectTurn,
  planForPair,
  planTurnLanguages,
  type DeclaredTurnLanguagePlan,
  type TurnLanguagePlan,
} from '../session/turn-language-plan';
import { languagePairLabel } from '../../../../libs/text-translation/language-pair-label';
import {
  TranslationMeter,
  type CreditStopReason,
} from '../../metering/translation-meter';
import { creditMultiplier } from '../../../../libs/credit-pricing/credit-pricing';
import { resolveLanguageVoice } from '../session/language-voice';
import {
  bufferStages,
  TurnTimeline,
  type ClauseDelivery,
  type TimedStage,
} from '../session/turn-timeline';
import {
  LIVE_TRANSLATION_COMMIT_CHARS,
  LIVE_TRANSLATION_RPM,
  STT_MIN_SPEECH_MS,
} from '../session/turn-tuning';
import type { StreamSocket } from '../session/stream-socket';
import { HeldClosingVoices } from '../session/held-closing-voices';
import { LivePreview } from '../session/live-preview';
import {
  FINAL_MODELS,
  SPECULATION_MODELS,
} from '../session/translation-model-policy';
import {
  MAX_CONCURRENT_MEETING_TURNS,
  MAX_CONCURRENT_TURNS_GLOBAL,
  MAX_CONCURRENT_TURNS_PER_SOCKET,
  MAX_CONCURRENT_TURNS_PER_USER,
  MAX_REMEMBERED_METRICS_ROWS,
  TURN_IDLE_SWEEP_MS,
  TURN_IDLE_TIMEOUT_MS,
} from '../session/turn-concurrency';

// Re-exported because the gateway and both specs import it from here.
export type { StreamSocket } from '../session/stream-socket';

/** A turn `start()` opened: its id, and how many languages it adds beyond the first. */
export interface StartedTurn {
  sessionId: string;
  /** The `alsoTranslateInto` targets the turn runs, which price it. */
  extraTargets: number;
}

/**
 * Recognition languages whose transcript spells foreign words by sound, so a
 * garbled loanword is worth asking a model to respell.
 *
 * Vietnamese only: the zipformer writes "open ai" for OpenAI. Parakeet writes
 * English words as English, and Paraformer writes the English inside Chinese
 * speech as Latin letters, not as Chinese characters standing for sounds.
 */
const RESPELLS_LOANWORDS: LanguageTable<boolean> = {
  vi: true,
  en: false,
  zh: false,
};

/**
 * The language modes this path runs. A start asking for any other is degraded
 * or refused by `admitLanguageMode`, never half-served: two-way runs declared
 * one-way, and an undeclared source is refused.
 */
const SERVED_MODES: readonly SessionLanguageMode[] = [
  'declared',
  'two-way',
  'detect',
];

/**
 * Why a start got less than it asked for although the engine could identify:
 * the cap. A two-way start runs one-way for it; a detect start is refused.
 */
const LID_CAPACITY_REASON = 'lid_capacity';

/** How one language of a turn is spoken; see `TranslationSessionService.speakIn`. */
interface SpeechLanguageOptions {
  /** The turn's stopwatch, for the primary language only; absent for an extra. */
  timeline?: TurnTimeline;
  /** Settles once the turn's final line is out; see `end()`. */
  afterLine?: Promise<void>;
  /** Tag for every frame, set whenever the start asked for extra languages. */
  lang?: LanguageCode;
  /** Called once this language's first audio is on the wire. */
  onFirstAudio?: () => void;
}

/**
 * Per-connection state machine for the WebSocket translation path.
 *
 * One connection carries up to {@link MAX_CONCURRENT_TURNS_PER_SOCKET} turns at
 * once, each named by its own `sessionId`: `client.session.start` opens one,
 * `client.audio.frame` feeds the turn its id names, `client.session.end` runs
 * STT → translate → TTS for that turn and streams the result back as transcript
 * plus raw audio frames.
 *
 * It used to carry exactly one. That was not a resource decision — it was what
 * let a speaker be cut off while their translation played, because capture had to
 * stop for the turn to be answered. Several turns in flight is what continuous
 * capture needs, and it is why every event on this path names its turn.
 *
 * Two things separate it from the REST path, both measured rather than assumed:
 *
 *  - Synthesis runs clause by clause, so audio starts playing at the first
 *    comma instead of the final full stop (see `clause-splitter`).
 *  - `client.turn.speculate` lets transcription and translation start on a
 *    suspected end of speech, so a confirmed endpoint finds them already done.
 */
@Injectable()
export class TranslationSessionService implements OnModuleDestroy {
  private readonly logger = new Logger(TranslationSessionService.name);
  private readonly registry = new SessionRegistry();
  /**
   * What the speaker on each connection has finished saying, for the turns that
   * mean nothing on their own.
   *
   * Beside the registry rather than inside it: the registry answers "is this
   * still the turn I started on", and this survives every turn of a connection.
   */
  private readonly context = new ConversationContext();
  /** What each connection's finished segments said, for a block retranslation. */
  private readonly finished = new FinishedSegments();
  /** Answers `client.block.retranslate`; see {@link BlockRetranslator}. */
  private readonly blocks: BlockRetranslator;
  /** The second pass over each finished turn's translation; see `TurnPolisher`. */
  private readonly polisher: TurnPolisher;
  /**
   * The turn a continuation is the rest of, for continuations only. Keyed by
   * the session object so it goes when the session does.
   */
  private readonly predecessors = new WeakMap<TurnSession, string>();
  /**
   * The turn opened just before each turn, for every turn: what an unsure
   * two-way final falls back on is that turn's decided language.
   */
  private readonly openedBefore = new WeakMap<TurnSession, string>();
  /**
   * The last voice each connection sent a vector for: the speaker a short
   * opening of the next turn is compared against (`planSpeakerSplit`).
   */
  private readonly lastVoices = new WeakMap<StreamSocket, number[]>();
  /** The turn opened most recently on each connection, for a held closing to wait on. */
  private readonly latestOpened = new WeakMap<StreamSocket, TurnSession>();
  /** Short closing pieces whose label waits for the next turn's voice. */
  private readonly closings = new HeldClosingVoices();
  /** Which sockets may identify languages; see {@link LidAdmission}. */
  private readonly lidAdmission = new LidAdmission<StreamSocket>();
  /** The declared-pair turns that asked for a mismatch hint; see `watchMismatch`. */
  private readonly mismatchWatch: LanguageMismatchWatch<StreamSocket>;
  /** The pair each watched turn is checked against; absent for every other turn. */
  private readonly watchedPairs = new WeakMap<TurnSession, LanguagePair>();
  /** Each identifying connection's lean towards its declared source, if it declared one. */
  private readonly priors = new WeakMap<
    StreamSocket,
    { source: LanguageCode | null; prior: SourcePrior }
  >();
  private readonly preview: LivePreview;
  private idleSweep: ReturnType<typeof setInterval> | null = null;
  /** What every turn on this process spends mid-sentence translations against. */
  private readonly budget: TranslationBudget;
  private readonly metricsFiled = new Set<string>();
  /**
   * Sockets whose client has gone.
   *
   * A repair outlives its turn, so when one finally answers the registry can no
   * longer say whether anybody is listening: a client between turns holds no
   * turns either. This is the only thing that distinguishes the two.
   *
   * A `WeakSet` so a departed socket is collectable the moment nothing else
   * refers to it — this set must not become the reason a connection's memory is
   * held for the life of the process.
   */
  private readonly gone = new WeakSet<StreamSocket>();
  /** What a turn may spend beyond its final translation; see the type. */
  private readonly costPolicy: TranslationCostPolicy;
  /** Turns ended because the connection ran out of credit, and why: their close says so. */
  private readonly creditStops = new WeakMap<TurnSession, CreditStopReason>();

  constructor(
    private readonly pipeline: PipelineTranslatorService,
    private readonly metrics: TurnMetricsRecorder,
    private readonly languageSupport: SpeechLanguageSupport,
    @Inject(LANGUAGE_IDENTIFIER)
    private readonly identifier: LanguageIdentifier,
    // Settles each turn's accepted audio when the turn leaves the registry.
    private readonly meter: TranslationMeter,
    // Optional so a spec that builds this service by hand runs today's
    // behaviour without a config; the app always provides one.
    @Optional() @Inject(ConfigService) config?: ConfigService<Env, true>,
  ) {
    this.costPolicy = config ? costPolicyFromEnv(config) : DEFAULT_COST_POLICY;
    // Once per process, so a replay arm can confirm from the log which policy
    // the turns it measured actually ran under.
    this.logger.log(
      `cost policy: speculationOverlap=${this.costPolicy.speculationOverlap ? 'on' : 'off'} ` +
        `speculationHomophones=${this.costPolicy.speculationHomophones ? 'on' : 'off'} ` +
        `liveCommitScale=${this.costPolicy.liveCommitScale}` +
        (config ? '' : ' (no config: defaults)'),
    );
    // Built in the constructor body, not as a field initializer. Under
    // `target: ES2022` field initializers run before the parameter properties
    // are assigned, so `this.pipeline` would still be undefined up there.
    this.preview = new LivePreview(this.pipeline, this.logger);
    this.mismatchWatch = new LanguageMismatchWatch<StreamSocket>({
      identify: (audio, pair) => this.identifyForMismatch(audio, pair),
      identifiable: () => this.languageSupport.identifiable(),
      notify: (socket, pair, detected) => {
        this.logger.log(
          `lid mismatch hint pair=${languagePairLabel(pair)} detected=${detected}`,
        );
        this.channelFor(socket).emit({
          type: 'server.language.mismatch',
          detected,
          languagePair: pair,
        });
      },
      isGone: (socket) => this.gone.has(socket),
      onError: (err) =>
        this.logger.warn(
          `lid mismatch check failed: ${err instanceof Error ? err.message : String(err)}`,
        ),
    });
    this.polisher = new TurnPolisher(
      this.pipeline.makeTranslationPolisher(),
      this.logger,
      (socket) => this.gone.has(socket),
    );
    this.blocks = new BlockRetranslator(
      this.finished,
      this.pipeline,
      this.logger,
      (socket) => this.gone.has(socket),
      {
        restore: (block) => this.restoreBlock(block),
        typeset: (block, restored, translations) =>
          this.typesetBlock(block, restored, translations),
      },
      this.pipeline.makeTranslationPolisher(),
      (seam) => this.readSeam(seam),
    );

    // ONE budget for the process, built here rather than per turn. A bucket per
    // turn would be no ceiling at all: the quota it guards belongs to the API
    // key pool, and every turn on this process draws from that pool at once.
    this.budget = new TranslationBudget({
      perUserRpm: LIVE_TRANSLATION_RPM,
    });

    // `unref` so this interval cannot be the reason a process refuses to exit — it is
    // housekeeping, not work anyone is waiting for.
    this.idleSweep = setInterval(
      () => this.sweepIdleTurns(),
      TURN_IDLE_SWEEP_MS,
    );
    this.idleSweep.unref?.();
  }

  /**
   * Refuses a start that a turn ceiling would refuse — per socket, per user,
   * process-wide, meetings — and tells the client so. Cheap and in memory, so
   * the gateway runs it BEFORE the credit admission: a socket looping starts
   * against a full ceiling must not reach the ledger (and hold a database
   * connection) for each one. `start` runs it again. True when refused.
   */
  refuseOverCapacity(
    socket: StreamSocket,
    options: Pick<SessionOptions, 'meeting'>,
    turnId?: string,
    userId?: string,
  ): boolean {
    // Each ceiling answers a question the others cannot. Refused before any
    // turn exists, so the only name these failures can carry is the one the
    // client supplied.
    if (this.registry.count(socket) >= MAX_CONCURRENT_TURNS_PER_SOCKET) {
      this.channelFor(socket, { turnId }).fail(
        'too_many_turns',
        `A connection may hold ${MAX_CONCURRENT_TURNS_PER_SOCKET} turns at once`,
      );
      return true;
    }
    // A start with no verified user has no account to pool under; the two
    // ceilings around this one still bound it.
    if (
      userId !== undefined &&
      this.registry.countForUser(userId) >= MAX_CONCURRENT_TURNS_PER_USER
    ) {
      this.channelFor(socket, { turnId }).fail(
        'too_many_turns',
        `Your account may hold ${MAX_CONCURRENT_TURNS_PER_USER} turns at once`,
      );
      return true;
    }
    if (this.registry.countGlobal() >= MAX_CONCURRENT_TURNS_GLOBAL) {
      this.channelFor(socket, { turnId }).fail(
        'too_many_turns',
        'The translator is at capacity; try again in a moment',
      );
      return true;
    }
    // Meeting legs share a smaller ceiling inside the global one, so the rest
    // stays free for /translate while a meeting talks continuously.
    if (
      options.meeting === true &&
      this.registry.countMeeting() >= MAX_CONCURRENT_MEETING_TURNS
    ) {
      this.channelFor(socket, { turnId }).fail(
        'too_many_turns',
        'Meetings are at translation capacity; try again in a moment',
      );
      return true;
    }
    return false;
  }

  /** Open a turn and tell the client the id its frames must carry. */
  start(
    socket: StreamSocket,
    options: SessionOptions,
    turnId?: string,
    /**
     * Who is spending this turn's mid-sentence translations.
     *
     * Optional, and a socket with no verified owner simply gets a bucket keyed
     * by its own turn: the per-user tier is about fairness between speakers, and
     * the process-wide tier is what actually guards the quota, so an
     * unattributed turn cannot spend past the ceiling either way.
     */
    userId?: string,
  ): StartedTurn | undefined {
    // The `session_busy` guard that used to stand here is gone, and only that
    // one. It refused a start while the socket's turn was mid-translation,
    // because a second turn would overwrite the first in a one-entry map and the
    // in-flight `end()` would then finish by deleting a turn the client had just
    // been handed. Keyed by session id, that collision cannot happen — there is
    // nothing left for the guard to protect.
    //
    // The two other emitters of `session_busy` are unrelated and stay: the one in
    // `end()` stops a turn being translated twice, and the one in
    // `TurnSession.acceptFrame` stops a frame landing in a buffer that `end()` is
    // already reading.
    //
    // The ceilings run again here, after the gateway's credit admission
    // awaited the ledger: other starts may have filled them meanwhile.
    if (this.refuseOverCapacity(socket, options, turnId, userId)) {
      return undefined;
    }

    // Which language mode the turn runs, decided before anything else is
    // built for it. A two-way start the engine cannot identify for is run as
    // its declared pair, and says so on `ready`; an undeclared source has no
    // such fallback and is refused, with a detail a client can act on.
    const admission = admitLanguageMode({
      pair: options.languagePair,
      twoWay: options.twoWay ?? false,
      identifiable: this.languageSupport.identifiable(),
      servedModes: SERVED_MODES,
    });
    if (!admission.admitted) {
      this.refuseLanguage(socket, turnId, admission.message, admission.detail);
      return undefined;
    }
    // Over the identification cap a two-way start runs as its declared pair,
    // like one the engine cannot identify for, and says which of the two. An
    // undeclared source has no pair to run instead, so it is refused.
    let mode = admission.mode;
    let modeReason: string | undefined =
      admission.mode === 'detect' ? undefined : admission.modeReason;
    if (
      mode !== 'declared' &&
      !this.lidAdmission.admit(socket, userId ?? `socket:${turnId ?? ''}`)
    ) {
      if (admission.mode === 'detect') {
        this.refuseLanguage(
          socket,
          turnId,
          'Too many conversations are identifying their language right now; choose the language you speak',
          LID_CAPACITY_REASON,
        );
        return undefined;
      }
      mode = 'declared';
      modeReason = LID_CAPACITY_REASON;
    }

    // Checked before a turn slot is spent on it: a language no configured
    // engine serves cannot be answered whatever else this turn holds. `null`
    // from either sidecar means "not known right now" and refuses nothing —
    // see `SpeechLanguageSupport`. The plan is decided exactly once, here, and
    // handed to the `TurnSession` below, so the turn that runs is the turn this
    // check approved — even once the identifier stops being a pure function of
    // the declared language. Deciding it before the turn exists is what lets
    // this refusal happen before a turn (and its budget, its live-translation
    // trigger) is even built.
    const decision =
      admission.mode === 'detect'
        ? detectDecision(admission.target)
        : mode === 'two-way'
          ? twoWayDecision(admission.pair)
          : undefined;
    // Extra targets ride on a declared one-way turn only: a two-way or detect
    // turn's target is not one fixed language to add others beside.
    const extras =
      mode === 'declared' && !options.twoWay
        ? (options.alsoTranslateInto ?? [])
        : [];
    const pairPlan =
      admission.mode === 'detect'
        ? undefined
        : planForPair(admission.pair, this.identifier, extras);
    // A turn whose language is decided while it is spoken may run as any of
    // its candidates, so every one has to be served: recognised in each, and
    // spoken in whatever each translates into — a detect turn heard in its
    // target speaks nothing, so only the target is ever asked to speak.
    const languageRefusal = (
      decision?.candidates.map((language) => decision.planIn(language)) ??
      (pairPlan ? [pairPlan] : [])
    )
      .map((turnPlan) =>
        this.languageSupport.refusal({
          recognition: turnPlan.recognition,
          spoken: turnPlan.spoken,
          // Resolved exactly as the `TurnSession` below will resolve it, per
          // spoken language: a language the client muted is never synthesized,
          // so an engine that cannot speak it right now refuses nothing.
          voiceOutput:
            turnPlan.spoken !== null &&
            resolveLanguageVoice(options, turnPlan.spoken).speak,
        }),
      )
      .find((refusal) => refusal !== null);
    if (languageRefusal) {
      this.channelFor(socket, { turnId }).fail(
        'language_unavailable',
        languageRefusal,
      );
      return undefined;
    }
    // Refused on the primary only. An extra the speech engine cannot speak is
    // still translated, and only its voice is dropped: the turn serves every
    // listener it can rather than none.
    const plan = pairPlan && this.servedVoices(pairPlan, options, turnId);

    const session = new TurnSession(options, turnId, {
      budget: this.budget,
      // Counted in the language the turn is RECOGNIZED in: that is the text
      // the trigger reads as it settles. A two-way turn's is known only once
      // its preview locks, which is also the first moment it can translate.
      commitChars: (language) =>
        Math.ceil(
          LIVE_TRANSLATION_COMMIT_CHARS[language] *
            this.costPolicy.liveCommitScale,
        ),
      speculationOverlap: this.costPolicy.speculationOverlap,
      userId,
      ...(plan ? { languages: plan } : {}),
      ...(decision ? { decision } : {}),
      learnedTerms: this.context.learnedTerms(socket),
    });
    this.registry.open(socket, session);
    this.latestOpened.set(socket, session);
    const watched = watchedPair(options, mode);
    if (watched !== null) this.watchedPairs.set(session, watched);
    const sessionId = session.sessionId;
    // Every accepted turn is noted, so the predecessor is always the turn
    // opened immediately before this one.
    const predecessor = this.context.opened(socket, sessionId);
    if (predecessor !== undefined) this.openedBefore.set(session, predecessor);
    if (session.continuesCut && predecessor !== undefined) {
      this.predecessors.set(session, predecessor);
    }
    this.logger.log(
      `session.start ${sessionId} pair=${languagePairLabel(options.languagePair)} mode=${mode}${modeReason ? ` (${modeReason})` : ''} voice=${options.voiceGender}${options.voiceByLanguage ? ` speak=${spokenFlags(options.voiceByLanguage)}` : ''} meeting=${options.meeting === true}`,
    );
    // Extra targets are extra translation and synthesis spend per turn, so who
    // asked for them is on record.
    if (extras.length > 0 && plan) {
      this.logger.log(
        `session.start ${sessionId} user=${userId ?? 'none'} alsoTranslateInto=${extras.join(',')} targets=${plan.targets.join(',')} voiced=${plan.voiced.join(',')}`,
      );
    }
    this.channelFor(socket, session).emit({
      type: 'server.session.ready',
      sessionId,
      turnId: session.turnId,
      mode,
      ...(modeReason ? { modeReason } : {}),
    });
    return { sessionId, extraTargets: extras.length };
  }

  /**
   * The plan with every extra voice the speech engine cannot speak right now
   * dropped, each with one warning. The primary was already checked.
   */
  private servedVoices(
    plan: DeclaredTurnLanguagePlan,
    options: SessionOptions,
    turnId: string | undefined,
  ): DeclaredTurnLanguagePlan {
    if (plan.voiced.length <= 1) return plan;
    const voiced = plan.voiced.filter((language) => {
      if (language === plan.spoken) return true;
      const refusal = this.languageSupport.refusal({
        recognition: plan.recognition,
        spoken: language,
        voiceOutput: resolveLanguageVoice(options, language).speak,
      });
      if (refusal === null) return true;
      this.logger.warn(
        `turn ${turnId ?? '(no turn id)'}: not voicing ${language}: ${refusal}`,
      );
      return false;
    });
    return voiced.length === plan.voiced.length ? plan : { ...plan, voiced };
  }

  /** Refuse a start on language grounds, with a detail a client can act on. */
  private refuseLanguage(
    socket: StreamSocket,
    turnId: string | undefined,
    message: string,
    detail: ServerErrorDetail,
  ): void {
    this.channelFor(socket, { turnId }).emit({
      type: 'server.error',
      code: 'language_unavailable',
      message,
      detail,
      turnId,
    } satisfies CataloguedServerError);
  }

  /**
   * Append one inbound audio frame to the turn its own id names.
   *
   * Returns the seconds of audio the turn accepted, 0 for a refused frame —
   * the only audio a connection is billed for.
   */
  pushFrame(socket: StreamSocket, frame: AudioFrame): number {
    // Routed by the frame's own id, which the contract has always carried.
    const session = this.registry.get(socket, frame.sessionId);
    if (!session) {
      // Two different faults, and telling them apart matters to a client that
      // may hold several turns. With nothing open the client has not started a
      // turn at all. With other turns open it named one this socket does not
      // have — closed, or never opened — and answering "send start first" there
      // would be false, since it already did.
      if (this.registry.count(socket) === 0) {
        this.channelFor(socket).fail(
          'no_active_session',
          'Send client.session.start first',
        );
      } else {
        this.channelFor(socket).fail(
          'frame_rejected',
          'Frame belongs to another session',
        );
      }
      return 0;
    }
    // `acceptFrame` compares the id again, which now looks redundant: the lookup
    // above already found the turn by it. It is kept as a second layer and must
    // not be tidied away — it is the guard that has a test proving two turns'
    // audio cannot mix, and it is what makes `TurnSession` safe to hand a frame
    // without knowing how the caller found it.
    const bytesBefore = session.buffered?.byteLength ?? 0;
    const rejection = session.acceptFrame(frame);
    if (rejection) {
      this.channelFor(socket, session).fail(rejection.code, rejection.message);
      // Only the length cap ends the turn, and reporting it is not enough: the
      // turn has to leave the registry or it keeps its buffer and stays usable.
      if (rejection.closesTurn) {
        // `turn_too_long` was another path that wrote no metrics row despite the
        // live preview having already spent requests on the turn.
        this.metrics.record(
          new TurnTimeline().toMetrics(
            session,
            session.buffered,
            false,
            rejection.code,
          ),
        );
        this.close(socket, session, rejection.code);
      }
      return 0;
    }

    this.preview.onAudio(
      session,
      this.channelFor(socket, session),
      () => this.registry.holds(socket, session),
      session.decision.identifying ? this.priorFor(socket, session) : undefined,
    );
    // Measured off the buffer itself, so it is exactly what the turn holds.
    const audio = session.buffered;
    return audio ? (audio.byteLength - bytesBefore) / audio.bytesPerSecond : 0;
  }

  /**
   * Start transcribing and translating what has been buffered so far, on the
   * client's suspicion that the speaker has stopped.
   *
   * Each pause replaces the previous guess rather than being ignored. The
   * client is not told anything: if a guess still matches at the endpoint,
   * `end()` silently arrives at an answer that is already computed.
   *
   * This used to allow one guess per turn, on the reasoning that a second would
   * double the cost. Measured, that reasoning was backwards. A guess is only
   * usable while no further audio follows it, so on a turn where the speaker
   * pauses and carries on, the single guess is spent on the first pause and can
   * never be redeemed — the turn pays for it AND for a full translation at the
   * end. Renewing costs the same two requests on such a turn and actually
   * arrives with an answer: 870ms to first audio instead of 1760ms. Only turns
   * that pause three times or more cost more than they used to, and
   * `MAX_SPECULATIONS_PER_TURN` in `session/translation-model-policy.ts` bounds
   * how much more.
   */
  speculate(socket: StreamSocket, sessionId?: string): void {
    const session = this.resolve(socket, sessionId);
    const audio = session?.buffered;
    if (!session || !audio || !session.canSpeculate()) return;

    // The guess runs before `end()` has a timeline to mark, so its stages are
    // kept here, with their own times, and replayed only if it is adopted.
    const stages: TimedStage[] = [];
    const launch = (continuation: Continuation) => {
      // A launch deferred behind the predecessor's wait can find the client
      // gone or the turn closed. Nobody would read the answer, and it would
      // still spend a recognition, a translation per target and a restore.
      // Rejected rather than resolved: `startSpeculation` swallows it, and a
      // guess that never ran must not look like one that heard nothing. Its own
      // class, because `end()` may already hold this promise as the reusable
      // guess, and there it is a client that left, not a failed turn.
      if (this.gone.has(socket) || !this.registry.holds(socket, session)) {
        return Promise.reject(new SpeculationNotLaunchedError());
      }
      return this.pipeline.transcribeAndTranslate(
        {
          audio: audio.toWav(),
          mimeType: 'audio/wav',
          models: SPECULATION_MODELS,
          purpose: 'speculation',
          // A guess most turns throw away; the homophone repair on it costs
          // a call whether or not the guess is the one shown.
          homophones: this.costPolicy.speculationHomophones,
          // The speculative pass must carry the same hints as the final one.
          // `usableSpeculation()` reuses this result verbatim when the audio has
          // not grown, so a speculation translated without the session's context
          // would be the version the listener actually hears — the hints would
          // then apply only to the turns that happened to speculate badly.
          hints: session.hints,
          learnedTerms: this.context.learnedTerms(socket),
          // And the same conversational context, for the same reason: a reused
          // speculation IS the answer, so one built without it would be the
          // version the listener hears. Same for the speech floor: a reused
          // guess must have been asked for the gate exactly as the final would.
          // The one gap is a continuation whose cut turn was still unfinished
          // at PREDECESSOR_WAIT_MS: the guess went out standalone and `end()`
          // reuses it as it is rather than wait on that turn a second time.
          context: continuation.context,
          continuesCut: continuation.continuesCut,
          minSpeechMs: STT_MIN_SPEECH_MS,
          // And the same display request: a reused speculation is the turn's
          // text, so one restored without it would leave the turn plain.
          restoreDisplay: restoreRequestFor(
            session,
            continuation.continued,
            this.context.learnedTerms(socket),
          ),
          onIdentifyUnavailable: this.identifyUnavailable,
          onStage: bufferStages(stages),
        },
        this.languagesFor(
          socket,
          session,
          continuation,
          this.context.learnedTerms(socket),
          true,
        ),
      );
    };
    session.startSpeculation(
      audio.byteLength,
      afterContinuation(this.continuationFor(socket, session), launch),
      stages,
    );
  }

  /**
   * The earlier speech a turn is translated and typeset against.
   *
   * For a turn that continues a forced cut, the cut turn itself is waited for
   * by name and put last, because it is the half of the sentence this one
   * completes. The latest turn to FINISH is not it often enough to matter:
   * the web client runs several turns at once, and the cut turn is usually
   * still being translated when its continuation's first speculation goes out.
   *
   * When the cut turn has nothing to offer in time — it heard nothing, aged
   * out, or is still unfinished at {@link PREDECESSOR_WAIT_MS} — the turn is
   * treated as standing alone. Context from the wrong sentence is worse than
   * none: for a 30-word piece it is exactly what the length gate withholds.
   *
   * The wait is not paid by the listener. A continuation's audio plays after
   * its predecessor's, and the predecessor's transcript exists well before
   * its own audio has finished.
   */
  private continuationFor(
    socket: StreamSocket,
    session: TurnSession,
  ): Continuation | Promise<Continuation> {
    const predecessor = this.predecessors.get(session);
    if (predecessor === undefined) {
      return {
        context: this.context.recall(socket),
        continuesCut: false,
        utterances: this.context.recallUtterances(socket),
      };
    }
    // Synchronous whenever there is nothing to wait for — which is almost
    // always — so a turn's request goes out in the same tick it always did.
    const settled = this.context.settledText(socket, predecessor);
    if (settled !== null)
      return this.continuing(socket, settled.text, predecessor);
    return this.context
      .textOf(socket, predecessor, PREDECESSOR_WAIT_MS)
      .then((text) => this.continuing(socket, text, predecessor));
  }

  /** The context for a continuation whose predecessor said `continued`, if anything. */
  private continuing(
    socket: StreamSocket,
    continued: string | undefined,
    predecessor: string,
  ): Continuation {
    const utterances = this.context.recallUtterances(socket);
    const finished = utterances.map((utterance) => utterance.text);
    if (continued === undefined) {
      return { context: finished, continuesCut: false, utterances };
    }
    const at = finished.lastIndexOf(continued);
    const others = at >= 0 ? utterances.filter((_, i) => i !== at) : utterances;
    const continuedLanguage =
      this.context.languageOf(socket, predecessor) ?? undefined;
    const ordered = [
      ...others,
      {
        text: continued,
        ...(continuedLanguage === undefined
          ? {}
          : { language: continuedLanguage }),
      },
    ];
    return {
      context: ordered.map((utterance) => utterance.text),
      continuesCut: true,
      continued,
      utterances: ordered,
      ...(continuedLanguage === undefined ? {} : { continuedLanguage }),
    };
  }

  /**
   * What a turn is recognised in and translated against: its plan for a
   * declared turn, and for a two-way one a resolver that decides the language
   * on what the recognition heard and only then picks the display restore and
   * the earlier speech that match it.
   *
   * `speculative` is the one difference a speculation makes: it asks what the
   * final WOULD decide and decides nothing. A guess must never fix a turn's
   * language; it is reused only if the final, asked at the endpoint, agrees.
   */
  private languagesFor(
    socket: StreamSocket,
    session: TurnSession,
    continuation: Continuation,
    learnedTerms: readonly string[],
    speculative: boolean,
  ): TurnLanguagePlan | TurnLanguageResolver {
    const { decision } = session;
    if (!decision.identifying) return session.languages;
    return {
      provisional: decision.language,
      candidates: decision.candidates,
      alternates:
        session.repairDisplay &&
        decision.candidates.some(
          (language) =>
            restoreRequestFor(session, undefined, [], language) !== undefined,
        ),
      resolve: (heard) => {
        const language = speculative
          ? decision.peekFinal(
              heard,
              this.priorFor(socket, session),
              this.fallbackFor(socket, session),
            ).language
          : this.decideFinal(socket, session, heard);
        const turn = continuationIn(continuation, language);
        return {
          plan: decision.planIn(language),
          restoreDisplay: restoreRequestFor(
            session,
            turn.continued,
            learnedTerms,
            language,
          ),
          context: turn.context,
          continuesCut: turn.continuesCut,
        };
      },
    };
  }

  /** The source prior of this connection, kept for as long as its source is. */
  private priorFor(socket: StreamSocket, session: TurnSession): SourcePrior {
    const source = declaredSource(session);
    const held = this.priors.get(socket);
    if (held?.source === source) return held.prior;
    const prior = new SourcePrior(source);
    this.priors.set(socket, { source, prior });
    return prior;
  }

  private fallbackFor(socket: StreamSocket, session: TurnSession) {
    return {
      previous: this.context.languageOf(socket, this.openedBefore.get(session)),
      source: declaredSource(session),
    };
  }

  /** Decide a two-way turn's final language and note it for the turns after it. */
  private decideFinal(
    socket: StreamSocket,
    session: TurnSession,
    heard: HeardLanguage | null,
  ): LanguageCode {
    const { decision } = session;
    const language = decision.decideFinal(
      heard,
      this.priorFor(socket, session),
      this.fallbackFor(socket, session),
    );
    this.context.noteLanguage(socket, session.sessionId, language);
    this.logger.log(
      `lid turn=${session.sessionId} mode=${decision.mode} lang=${language} ` +
        `conf=${heard?.confidence?.toFixed(3) ?? 'n/a'} lockedAtMs=${decision.lockedAtMs ?? 'n/a'} ` +
        `overridden=${decision.overridden} switches=${decision.switches} via=${decision.via}`,
    );
    return language;
  }

  /**
   * A reused speculation, if it may be this turn's answer. For a two-way turn,
   * only when the final decides the language the speculation was translated
   * in; otherwise null, and the turn is read again.
   */
  /** {@link adoptIfAgreed}, recording on the timeline when the guess was not reused. */
  private async adoptOrNote(
    socket: StreamSocket,
    session: TurnSession,
    reusable: Promise<TranslatedTurnText>,
    timeline: TurnTimeline,
  ): Promise<TranslatedTurnText | null> {
    // Read before the await: they belong to the guess `reusable` is.
    const stages = session.speculationStages();
    const adopted = await this.adoptIfAgreed(socket, session, reusable);
    if (adopted === null) timeline.markSpeculationReused(false);
    // An adopted guess's stages ARE this turn's; they ran before the
    // endpoint, so they come out negative. A rejected one's never happened
    // for this turn, which is timed by the pipeline it runs instead.
    else timeline.replay(stages);
    return adopted;
  }

  /**
   * Hand a finished, watched turn to the mismatch watch; a no-op for any other
   * turn. Called for a turn whose line went out and for one the declared
   * recognizer decoded to nothing, always after the client has its outcome.
   */
  private watchMismatch(
    socket: StreamSocket,
    session: TurnSession,
    audio: TurnAudio,
  ): void {
    const pair = this.watchedPairs.get(session);
    if (pair === undefined) return;
    this.mismatchWatch.check(
      socket,
      pair,
      audio.secondsAt(audio.byteLength),
      () => audio.toWav(),
    );
  }

  /**
   * Which of the pair's two languages a finished turn was spoken in, by its own
   * recognition with both as candidates. The sidecar gates it on Silero speech
   * first, so a turn under the floor is answered without identifying or
   * decoding. Hotwords are left out: identification never reads them, and the
   * text this decode produces is thrown away.
   */
  private async identifyForMismatch(
    audio: Buffer,
    pair: LanguagePair,
  ): Promise<HeardLanguage | null> {
    const candidates = [pair.source, pair.target];
    // Identify-only first: the language model alone, no decode. A sidecar that
    // predates that call still answers through a whole recognition with
    // candidates, whose text is discarded, so an older deployment keeps the hint.
    const identified = await this.pipeline.identifyLanguage({
      audio,
      mimeType: 'audio/wav',
      candidates,
      minSpeechMs: MISMATCH_MIN_SPEECH_MS,
      onIdentifyUnavailable: this.identifyUnavailable,
    });
    const heard = identified.served
      ? identified.heard
      : (
          await this.pipeline.transcribe({
            audio,
            mimeType: 'audio/wav',
            language: pair.source,
            candidates,
            minSpeechMs: MISMATCH_MIN_SPEECH_MS,
            onIdentifyUnavailable: this.identifyUnavailable,
          })
        ).heard;
    this.logger.log(
      `lid mismatch check pair=${languagePairLabel(pair)} via=${identified.served ? 'identify' : 'transcribe'} ` +
        `heard=${heard?.language ?? 'n/a'} ` +
        `conf=${heard?.confidence?.toFixed(3) ?? 'n/a'} speechMs=${heard?.speechMs ?? 'n/a'}`,
    );
    return heard ?? null;
  }

  /** Told by the provider when the engine refused `candidates`: ask it again now. */
  private readonly identifyUnavailable = (): void => {
    void this.languageSupport.refreshNow().catch(() => undefined);
  };

  private async adoptIfAgreed(
    socket: StreamSocket,
    session: TurnSession,
    reusable: Promise<TranslatedTurnText>,
  ): Promise<TranslatedTurnText | null> {
    const guess = await reusable;
    const { decision } = session;
    if (decision.identifying) {
      const heard = guess.heard ?? null;
      const language = decision.decided
        ? decision.language
        : decision.peekFinal(
            heard,
            this.priorFor(socket, session),
            this.fallbackFor(socket, session),
          ).language;
      if (language !== guess.language) return null;
      if (!decision.decided) this.decideFinal(socket, session, heard);
    }
    return this.adopt(session, guess);
  }

  /** Close the turn: transcribe, translate, synthesize, stream the result. */
  async end(socket: StreamSocket, sessionId?: string): Promise<void> {
    const session = this.resolve(socket, sessionId);
    if (!session) {
      this.channelFor(socket).fail('no_active_session', 'No turn is open');
      return;
    }
    if (!session.isListening) {
      this.channelFor(socket, session).fail(
        'session_busy',
        'The turn is already being translated',
      );
      return;
    }
    const audio = session.buffered;
    if (!audio || audio.isEmpty) {
      // Recorded, where it used to be skipped. `LivePreview` may already have
      // spent transcription and translation requests on this turn, so a turn that
      // ends with no audio is not a free turn — leaving it out made
      // requests-per-minute computed from the log read lower than reality, and
      // continuous capture produces more of these than any other mode.
      // Logged beside the metrics row, because the row and the log answer
      // different questions. The row counts these turns; the log is what lets a
      // specific missing utterance be traced to this branch rather than to a
      // blank transcript or a refusal, which is exactly what could not be done
      // for the two utterances that went missing from the recorded conversations.
      this.logger.warn(
        `Turn ended with no audio: session=${session.sessionId} ` +
          `buffered=${audio ? audio.byteLength : 0}B`,
      );
      this.metrics.record(
        new TurnTimeline().toMetrics(session, audio, false, 'no_audio'),
      );
      this.channelFor(socket, session).fail(
        'no_audio',
        'The turn carried no audio',
      );
      this.close(socket, session, 'no_audio');
      return;
    }

    session.beginTranslating();
    const timeline = new TurnTimeline();
    const record = (completed: boolean, reason?: string) =>
      this.metrics.record(
        timeline.toMetrics(session, audio, completed, reason),
      );
    // Read once for the whole turn: every recognition below whose text can end
    // up in a saved turn — the final, the whole-turn source beside a split, and
    // each split piece — asks the sidecar for the same floor.
    const minSpeechMs = STT_MIN_SPEECH_MS;

    // Started HERE, beside the translation rather than after it. The sidecar
    // exposes a second endpoint precisely so this cost overlaps work that was
    // happening anyway; awaited at the call site it would become serial and buy
    // nothing. It is awaited below, once the turn's text is already on its way.
    //
    // Independent of the speculation branch: an embedding needs the audio, not
    // the transcript, so a reused guess does not remove the need for one.
    const embedding = session.embedSpeaker
      ? this.pipeline.embedSpeaker({
          audio: audio.toWav(),
          mimeType: 'audio/wav',
        })
      : null;
    // Observed, never awaited here: the turn waits for it exactly where it
    // always did. A failed embedding resolves null, but a rejection must not
    // go unhandled on this side branch either.
    void embedding?.then(
      () => timeline.markStage('embeddingDone'),
      () => undefined,
    );

    try {
      const reusable = session.usableSpeculation();
      timeline.markSpeculationReused(reusable !== null);
      if (reusable !== null) {
        timeline.markSpeculationInFlight(session.speculationInFlight());
      }
      // Whether this turn could hold a change of voice — decided from the audio
      // alone, synchronously, before anything is spent. A turn that could not
      // takes exactly the path it always took.
      const candidate =
        embedding && session.splitSpeakers
          ? findSplitCandidate(audio.pcm(), audio.sampleRate, {
              hasPreviousVoice: this.lastVoices.has(socket),
            })
          : null;
      timeline.markSplitCandidate(candidate !== null);
      // The earlier speech this turn is translated against, resolved only by
      // the paths that send a request. For a continuation that may mean waiting
      // up to PREDECESSOR_WAIT_MS on the cut turn by name (`continuationFor`);
      // any other turn reads whatever has FINISHED on this socket, at once.
      //
      // A reused speculation that will not be split sends nothing, so it waits
      // on nothing. Its request went out with the context there was when it
      // launched; if the cut turn was late then, it went out standalone, and
      // waiting for that turn now would hold this one for context no request
      // reads.
      const withContinuation = <T>(
        use: (continuation: Continuation) => Promise<T>,
      ): Promise<T> =>
        afterContinuation(this.continuationFor(socket, session), use);
      const { translated, split, vector, pieceAudioMs } = candidate
        ? await withContinuation((continuation) =>
            this.translateMaybeSplit(
              socket,
              session,
              audio,
              candidate,
              reusable,
              continuation,
              minSpeechMs,
              this.context.learnedTerms(socket),
              timeline,
            ),
          )
        : {
            translated:
              (reusable
                ? await this.adoptOrNote(socket, session, reusable, timeline)
                : null) ??
              (await withContinuation((continuation) =>
                this.pipeline.transcribeAndTranslate(
                  {
                    audio: audio.toWav(),
                    mimeType: 'audio/wav',
                    models: FINAL_MODELS,
                    purpose: 'final',
                    hints: session.hints,
                    learnedTerms: this.context.learnedTerms(socket),
                    context: continuation.context,
                    continuesCut: continuation.continuesCut,
                    minSpeechMs,
                    restoreDisplay: restoreRequestFor(
                      session,
                      continuation.continued,
                      this.context.learnedTerms(socket),
                    ),
                    scriptRetry: this.scriptRetryFor(session),
                    onIdentifyUnavailable: this.identifyUnavailable,
                    onStage: timeline.onStage,
                    onCorrectionsLate: () => timeline.markCorrectionsLate(),
                  },
                  this.languagesFor(
                    socket,
                    session,
                    continuation,
                    this.context.learnedTerms(socket),
                    false,
                  ),
                ),
              )),
            split: null,
            vector: undefined,
            pieceAudioMs: undefined,
          };
      // A split turn's text came from its pieces, not from the speculation that
      // was sitting there — true whether every piece survived or the split
      // collapsed to one survivor (`vector` set, `split` null either way).
      if (split || vector) timeline.markSpeculationReused(false);
      // The SPOKEN translation's length, not the sum of every target: this
      // number feeds a latency table built around what the listener actually
      // hears.
      timeline.markTranslated(spokenTextOf(session, translated));
      timeline.markFinalSource(
        finalSourceOf(session, audio, translated, split, vector, timeline),
      );
      // Recorded HERE, at the first point the turn has a final source text —
      // before the emit, the embedding, and the clause-by-clause delivery, any
      // of which can take seconds while the next turn is already being
      // translated. A turn whose text exists but whose audio is still playing
      // has finished saying its sentence, which is the only sense of "finished"
      // this list is about.
      //
      // A transcript-only turn is not: it was translated against nothing, and
      // the turns that are translated read this list as their context.
      //
      // What came BEFORE this turn is read first: the polish below reads it as
      // context, and must not be handed the very turn it is editing.
      const earlier = this.context.recall(socket);
      if (session.languages.targets.length > 0) {
        for (const piece of split?.pieces ?? [translated]) {
          this.context.remember(
            socket,
            piece.sourceText,
            session.sessionId,
            session.languages.recognition,
          );
        }
      }

      // The client may have gone while the pipeline was working; finishing the
      // turn for nobody costs real quota and writes to a closed socket.
      //
      // Recorded as abandoned rather than not recorded at all. The old comment
      // here was right that a `finally` would file these as fast successes, and
      // wrong that the answer was silence: the quota was spent either way, so a
      // row that says `abandoned` is the only version of this file that can
      // account for it. It is marked incomplete, so a latency table that filters
      // on `completed` is unaffected.
      if (!this.registry.holds(socket, session)) {
        record(false, 'abandoned');
        return;
      }

      // The respelling is part of the line and of nothing else, so only the
      // line waits for it. A turn that needs none keeps the order it always had
      // — line, label, then speech. A turn that does need one (~0.6 s,
      // measured 2026-10-07) starts its speech beside it instead, once the
      // speaker vectors it always waited for are in: the client routes audio by
      // session id, not by transcript, so a frame ahead of the final plays the
      // same. What must NOT overtake the final is an error, because the client
      // forgets a turn on a turn-scoped error and would drop the final after
      // it — so the speech path holds its one error until the line is out.
      const pieces = split?.pieces ?? [translated];
      const respelling = Promise.all(
        pieces.map((piece) =>
          this.respellingsFor(
            socket,
            session,
            piece.sourceText,
            piece.translations,
          ),
        ),
      );
      let lineOut!: () => void;
      const afterLine = new Promise<void>((done) => (lineOut = done));
      const speaking =
        session.speakingLanguages.length > 0 &&
        this.wantsRespelling(session, pieces)
          ? Promise.resolve(split ? split.vectors : (vector ?? embedding)).then(
              () =>
                this.speak(socket, session, translated, timeline, afterLine),
            )
          : undefined;
      void speaking?.catch(() => undefined);
      // Settled however this block ends — a throw from the emit included —
      // because a speech path holding an error waits on it and would wait
      // forever otherwise.
      try {
        const respellings = await respelling;

        // The respelling is an await the check above does not cover: a client
        // that left during it is the same abandoned turn as one that left before.
        if (!this.registry.holds(socket, session)) {
          record(false, 'abandoned');
          return;
        }

        if (split) {
          await this.emitPieces(socket, session, split, respellings, earlier);
          timeline.markStage('lineSent');
        } else {
          // Computed BEFORE the emit so the finished line arrives already typeset.
          // Reached only from this point — after a FINAL transcript, on the turn's
          // real text — which is what keeps "never for a speculation" true by
          // construction rather than by a check: `speculate()` has no path here.
          const corrections = this.keepTranslatedSpellings(
            translated.sourceText,
            translated.corrections,
            translated.translations,
          );
          // The fusion's share of what the line carries, by identity: the
          // guards above only ever drop corrections, never rebuild them.
          const fused = translated.fusedCorrections;
          if (fused !== undefined) {
            timeline.markFused(
              corrections?.filter((c) => fused.includes(c)).length ?? 0,
            );
          }
          const display = this.displayFor(
            session,
            translated.sourceText,
            translated.restored,
            translated.translations,
            respellings[0],
            corrections,
          );

          this.channelFor(socket, session).emit({
            type: 'server.transcript.final',
            sessionId: session.sessionId,
            segment: session.toSegment(
              translated.sourceText,
              translated.translations,
            ),
            ...(display === undefined ? {} : { display }),
          });
          timeline.markStage('lineSent');
          // After the line is out and never awaited: the draft is what the
          // listener hears, and the edit only replaces what they read. The
          // server's own record (`rememberSegment`) keeps the draft; it holds
          // only the source for later context and block joins, which the
          // polish never changes.
          this.polisher.polish(socket, this.channelFor(socket, session), {
            userId: session.userId,
            sessionId: session.sessionId,
            sourceText: translated.sourceText,
            source: session.languages.recognition,
            translations: translated.translations,
            context: earlier,
          });
          this.rememberSegment(
            socket,
            session,
            session.sessionId,
            translated.sourceText,
            { ...translated, corrections },
            respellings[0],
          );

          // After the transcript is out, so a slow sidecar delays a label and never
          // the sentence. A failed embedding resolves null and the turn simply
          // carries no vector.
          //
          // `vector`, when set, is a one-survivor split's own piece vector — it
          // must win over `embedding`, the WHOLE turn's vector, because the whole
          // turn includes the dropped non-speech the survivor does not.
          const heard = await (vector ?? embedding);
          if (heard && carriesVoice(heard.vector)) {
            this.lastVoices.set(socket, heard.vector);
            this.closings.heard(socket, session, heard.vector);
          }
          if (heard && this.registry.holds(socket, session)) {
            this.channelFor(socket, session).emit({
              type: 'server.turn.embedding',
              sessionId: session.sessionId,
              vector: heard.vector,
              dim: heard.vector.length,
              // The SURVIVOR's own duration when `vector` is a one-survivor
              // split's piece vector — the whole turn's byte length would still
              // count the non-speech the other piece was dropped for, which is
              // exactly what this vector does NOT carry.
              audioMs:
                pieceAudioMs ??
                Math.round(audio.secondsAt(audio.byteLength) * 1000),
              // Buffer time and speech time, both, because they are different
              // quantities: `audioMs` counts the pre-roll and the hangover, and one
              // measured turn held 720ms of speech inside a 1540ms buffer. The
              // client's floor is measured in the second one.
              speechMs: heard.speechMs,
            });
          }
        }
      } finally {
        lineOut();
      }
      // After the line is out and never awaited, so the turn's own decode,
      // translation and speech are exactly what they were without it.
      this.watchMismatch(socket, session, audio);

      const delivery = await (speaking ??
        this.speak(socket, session, translated, timeline));
      timeline.markAudio(delivery);

      // A client that leaves part-way through delivery is the same case as one
      // that left before it, and is now answered the same way: recorded as
      // abandoned and incomplete, so the quota it spent is accounted for without
      // its truncated timings polluting a table of turns that finished.
      if (delivery.stoppedBy === 'client_gone') {
        record(false, 'abandoned');
        return;
      }

      // A turn the listener never heard through is not a completed turn, and
      // both the metrics row and the closing reason have to say so — the client
      // has just been sent an error explaining why the audio stopped.
      //
      // `voice_off` is the exception, and it is a real one: that turn delivered
      // everything it was asked to deliver, so it counts as COMPLETED. The reason
      // still travels, because "finished with no audio because none was wanted"
      // and "finished with no audio" have to stay distinguishable in the metrics —
      // otherwise every text-only turn reads as a synthesis that produced nothing.
      const wanted =
        delivery.stoppedBy === undefined || delivery.stoppedBy === 'voice_off';
      record(wanted, delivery.stoppedBy);
      this.close(socket, session, delivery.stoppedBy ?? 'completed');
    } catch (err) {
      // The reused guess never launched because the client left or the turn
      // closed while it waited on its cut turn: the same case as a client gone
      // after the request, filed the same way.
      if (err instanceof SpeculationNotLaunchedError) {
        record(false, 'abandoned');
        return;
      }
      // A turn the caller itself asked the sidecar to refuse on speech grounds
      // ends quietly: no error banner, no final, no vector — just a metrics row
      // so the rate is countable. An empty decode the gate did NOT cause still
      // falls through to the ordinary failure path below and keeps its banner.
      if (err instanceof NoSpeechDetectedException) {
        record(false, 'no_speech');
        this.close(socket, session, 'no_speech');
        return;
      }
      // Recorded on the way out too, so a latency table cannot mistake an
      // unwritten failure for the absence of failures. First statement in the
      // handler: if reporting the failure threw, the row would otherwise be lost.
      record(false, 'error');
      this.reportTurnFailure(socket, session, err);
      this.close(socket, session, 'error');
      // An empty decode is the commonest shape of a wrong pair: an English
      // model handed Vietnamese answers empty far more often than it answers
      // wrong. It is usually a turn Silero cleared the gate on, but a sidecar
      // that reports no `speechMs` throws it too, ungated; either way it is
      // checked after the client has been told, and the watch's own floor and
      // caps (the identify call's 2 s Silero floor answers a short or silent
      // turn with no identification) decide whether it counts at all. The
      // gated `NoSpeechDetectedException` above is not: the sidecar measured it
      // under `STT_MIN_SPEECH_MS`, so it can never clear the watch's 2 s floor,
      // and checking it would only hold the watch's one slot for nothing.
      if (err instanceof EmptyTranscriptException) {
        this.watchMismatch(socket, session, audio);
      }
    }
  }

  /**
   * Translate a turn that could hold two voices: split between them if the
   * plan finds a change, whole otherwise — and whole again on any failure.
   * Splitting is an enhancement on a translator; it may cost a label, never a
   * sentence.
   *
   * **Nothing is paid twice.** The whole turn's transcript runs beside the plan
   * (the recognizer is local and fast), but the translation — the metered,
   * laddered model — waits for the plan's answer, so a split turn never buys a
   * whole-turn translation it throws away. A reusable speculation was already
   * paid for and is simply dropped if the turn splits.
   *
   * The plan is bounded by {@link SPLIT_PLAN_DEADLINE_MS}: a sidecar that is
   * slow to embed costs this turn its split, not its latency.
   */
  private async translateMaybeSplit(
    socket: StreamSocket,
    session: TurnSession,
    audio: TurnAudio,
    candidate: SplitCandidate,
    reusable: Promise<TranslatedTurnText> | null,
    continuation: Continuation,
    minSpeechMs: number,
    /** This conversation's learned spellings, as recognizer hotwords. */
    learnedTerms: string[],
    /** Told when the guess is rejected, so the turn's row says so. */
    timeline: TurnTimeline,
  ): Promise<{
    translated: TranslatedTurnText;
    split: SplitTurn | null;
    /**
     * Set only when a split collapsed to one surviving piece: that piece's own
     * vector, to emit instead of the whole turn's (which still includes the
     * non-speech the other piece was dropped for). Undefined on every other
     * path — the ordinary whole-turn `embedding` applies there.
     */
    vector?: Promise<SpeakerEmbeddingResult | null>;
    /**
     * Set together with {@link vector}: the surviving piece's own duration, in
     * ms, to report as `server.turn.embedding`'s `audioMs` instead of the whole
     * turn's — the whole turn still counts the non-speech the other piece was
     * dropped for. Undefined on every other path.
     */
    pieceAudioMs?: number;
  }> {
    const { hints, decision } = session;
    let plan = session.languages;
    // A two-way turn reads the whole turn even beside a reusable guess: its
    // language is decided ONCE, on the whole turn, before any piece is read,
    // and every piece is then read in that language.
    const identifying = decision.identifying;
    const languages = this.languagesFor(
      socket,
      session,
      continuation,
      learnedTerms,
      false,
    );
    let wholeSource =
      reusable && !identifying
        ? null
        : this.pipeline.transcribe({
            audio: audio.toWav(),
            mimeType: 'audio/wav',
            language: plan.recognition,
            hints,
            learnedTerms,
            minSpeechMs,
            // Whether a display will be corrected is the same question
            // `restoreRequestFor` answers further down; asked here because the
            // second decode rides on this one request.
            alternates:
              'resolve' in languages
                ? languages.alternates
                : restoreRequestFor(
                    session,
                    continuation.continued,
                    learnedTerms,
                  ) !== undefined,
            ...('resolve' in languages
              ? {
                  candidates: languages.candidates,
                  onIdentifyUnavailable: this.identifyUnavailable,
                }
              : {}),
          });
    // Both may settle while the plan is still out; an unhandled rejection takes
    // the process down. The awaits below still see the failure.
    void reusable?.catch(() => undefined);
    void wholeSource?.catch(() => undefined);

    const started = Date.now();
    // Read once: the same voice plans the split and stands in for an opening
    // that belongs to it, even if another turn's vector lands in between.
    const previousVoice = this.lastVoices.get(socket) ?? null;
    const spans = await withDeadline(
      planSpeakerSplit(
        candidate,
        async (span) => {
          const piece = await this.pipeline.embedSpeaker({
            audio: audio.toWav(
              audio.byteAtMs(span.startMs),
              audio.byteAtMs(span.endMs),
            ),
            mimeType: 'audio/wav',
          });
          return piece?.vector ?? null;
        },
        previousVoice,
      ).catch(() => null),
      SPLIT_PLAN_DEADLINE_MS,
    );
    const planMs = Date.now() - started;

    let turn = continuation;
    if (identifying) {
      const first = await wholeSource!.catch(() => null);
      const heard = first?.heard ?? {
        language: plan.recognition,
        confidence: null,
      };
      const language = this.decideFinal(socket, session, heard);
      plan = session.languages;
      turn = continuationIn(continuation, language);
      // Decided against what was heard (an unsure turn's fallback): the whole
      // turn's text belongs to the decided language's engine.
      if (first !== null && language !== heard.language) {
        wholeSource = this.pipeline.transcribe({
          audio: audio.toWav(),
          mimeType: 'audio/wav',
          language,
          hints,
          learnedTerms,
          minSpeechMs,
          alternates:
            restoreRequestFor(
              session,
              turn.continued,
              learnedTerms,
              language,
            ) !== undefined,
        });
        void wholeSource.catch(() => undefined);
      }
    }

    let split: SplitTurn | null = null;
    if (spans) {
      try {
        split = await translateSplitTurn(this.pipeline, audio, spans, {
          plan,
          hints,
          learnedTerms,
          models: FINAL_MODELS,
          context: turn.context,
          continuesCut: turn.continuesCut,
          restoreDisplay: restoreRequestFor(
            session,
            turn.continued,
            learnedTerms,
            plan.recognition,
          ),
          minSpeechMs,
          scriptRetry: this.scriptRetryFor(session),
          previousVoice,
          logger: this.logger,
        });
      } catch (err) {
        this.logger.warn(
          `speaker split failed, turn translated whole: ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
      }
    }
    this.logger.log(
      `speaker split: session=${session.sessionId} plan=${planMs}ms ` +
        (split
          ? `pieces=${split.pieces.length} cuts=${spans!
              .slice(1)
              .map((s) => s.startMs)
              .join(',')}ms` +
            (spans![0]!.continuesPrevious ? ' lead=previous' : '')
          : 'whole'),
    );
    if (split) {
      // One surviving piece ships unsplit: `count: 1` is not a shape the wire
      // schema accepts (`split.count` is `min(2)`), and a turn with one voice
      // in it is simply a whole turn whose vector happens to come from a
      // narrower stretch of the audio than usual.
      if (split.pieces.length === 1) {
        const piece = split.pieces[0]!;
        return {
          translated: {
            sourceText: piece.sourceText,
            translations: piece.translations,
            ...(piece.restored === undefined
              ? {}
              : { restored: piece.restored }),
            ...(piece.corrections === undefined
              ? {}
              : { corrections: piece.corrections }),
          },
          split: null,
          vector: split.vectors.then((vectors) => vectors[0] ?? null),
          pieceAudioMs: piece.endMs - piece.startMs,
        };
      }
      return {
        translated: joinPieces(split.pieces, plan.targets),
        split,
      };
    }

    if (reusable) {
      // `adoptOrNote`, not `adoptIfAgreed`: a guess decided in another language
      // is not the turn's text, and the row must not say it was.
      const adopted = await this.adoptOrNote(
        socket,
        session,
        reusable,
        timeline,
      );
      if (adopted !== null) return { translated: adopted, split: null };
    }
    const {
      text: sourceText,
      pauses,
      leadPause,
      alternates,
      alternateWaitMs,
    } = await wholeSource!;
    // The same stages `transcribeAndTranslate` reports, for the whole turn
    // this path reads itself. Stamped when awaited, so `sttDone` is when the
    // turn could go on, not when the decode beside the split plan finished.
    timeline.markStage('sttDone');
    if (alternateWaitMs !== undefined)
      timeline.markDuration('alternateWait', alternateWaitMs);
    // Heard as nothing: the ordinary path owns what that means for a turn —
    // the warning, and the rejection the caller reports.
    if (!sourceText.trim()) {
      return {
        translated: await this.pipeline.transcribeAndTranslate(
          {
            audio: audio.toWav(),
            mimeType: 'audio/wav',
            models: FINAL_MODELS,
            purpose: 'final',
            hints,
            learnedTerms,
            context: turn.context,
            continuesCut: turn.continuesCut,
            minSpeechMs,
            restoreDisplay: restoreRequestFor(
              session,
              turn.continued,
              learnedTerms,
              plan.recognition,
            ),
            scriptRetry: this.scriptRetryFor(session),
            onStage: timeline.onStage,
            onCorrectionsLate: () => timeline.markCorrectionsLate(),
          },
          plan,
        ),
        split: null,
      };
    }
    const display = restoreRequestFor(
      session,
      turn.continued,
      learnedTerms,
      plan.recognition,
    );
    const restoring = display
      ? this.pipeline.restoreDisplay(sourceText, plan.recognition, {
          ...display,
          ...(pauses === undefined ? {} : { pauses }),
        })
      : undefined;
    let fusing: Promise<readonly TranscriptCorrection[]> | undefined;
    const correcting = display
      ? this.pipeline.correctTranscript(
          sourceText,
          plan.recognition,
          turn.context,
          alternates,
          mergeHotwords(hints?.hotwords, learnedTerms),
          undefined,
          (accepted) => {
            fusing = accepted;
          },
        )
      : undefined;
    const translations = await this.pipeline.translateAll({
      text: sourceText,
      source: plan.recognition,
      targets: plan.targets,
      models: FINAL_MODELS,
      purpose: 'final',
      hints,
      context: turn.context,
      continuesCut: turn.continuesCut,
      scriptRetry: this.scriptRetryFor(session),
      onFirstToken: () => timeline.markStage('mtFirstToken'),
    });
    timeline.markStage('mtDone');
    const restored = await restoring;
    if (restoring) timeline.markStage('restoreDone');
    const corrections = await settleCorrections(correcting, () => {
      this.logger.log('correction late, dropped');
      timeline.markCorrectionsLate();
    });
    if (correcting) timeline.markStage('correctionsDone');
    timeline.markStage('translationsReady');
    return {
      translated: {
        sourceText,
        translations,
        ...(restored === undefined ? {} : { restored }),
        ...(corrections === undefined ? {} : { corrections }),
        ...(fusing === undefined
          ? {}
          : {
              fusedCorrections: corrections === undefined ? [] : await fusing,
            }),
        ...(pauses === undefined ? {} : { pauses }),
        ...(leadPause === undefined ? {} : { leadPause }),
      },
      split: null,
    };
  }

  /**
   * Send each voice's piece as a turn of its own: every final, then every vector.
   *
   * Each piece is `<turn>#<index>`, so the client keys it apart from the turn it
   * opened and joins it back through `split.parentSessionId` for what only the
   * client measured — capture times, and whether the audio was heard. The audio
   * itself stays one stream under the turn's own id: playback is ordered by turn,
   * and one turn is still one thing said into the microphone.
   */
  private async emitPieces(
    socket: StreamSocket,
    session: TurnSession,
    { pieces, vectors }: SplitTurn,
    /** Each piece's accepted respellings, by piece index. */
    respellings: readonly Respellings[],
    /** What was said before this turn, for the polish; each piece adds its predecessors. */
    earlier: readonly string[] = [],
  ): Promise<void> {
    const channel = this.channelFor(socket, session);
    const ids = pieces.map((_, index) => `${session.sessionId}#${index}`);
    pieces.forEach((piece, index) => {
      const corrections = this.keepTranslatedSpellings(
        piece.sourceText,
        piece.corrections,
        piece.translations,
      );
      const display = this.displayFor(
        session,
        piece.sourceText,
        piece.restored,
        piece.translations,
        respellings[index],
        corrections,
      );
      channel.emit({
        type: 'server.transcript.final',
        sessionId: ids[index]!,
        segment: session.toSegment(
          piece.sourceText,
          piece.translations,
          ids[index],
        ),
        ...(display === undefined ? {} : { display }),
        split: {
          parentSessionId: session.sessionId,
          index,
          count: pieces.length,
          startMs: piece.startMs,
          endMs: piece.endMs,
          reachesEnd: piece.reachesEnd,
        },
      });
      this.polisher.polish(socket, channel, {
        userId: session.userId,
        sessionId: ids[index]!,
        sourceText: piece.sourceText,
        source: session.languages.recognition,
        translations: piece.translations,
        context: [
          ...earlier,
          ...pieces.slice(0, index).map((before) => before.sourceText),
        ],
      });
      this.rememberSegment(
        socket,
        session,
        ids[index]!,
        piece.sourceText,
        { ...piece, corrections },
        respellings[index],
        piece.span,
      );
    });
    // After every line is out, as for a whole turn: a label may wait on the
    // sidecar, a sentence never does.
    const heard = await vectors;
    if (!this.registry.holds(socket, session)) return;
    const send = (
      index: number,
      vector: readonly number[],
      speechMs: number,
    ) => {
      if (this.gone.has(socket)) return;
      channel.emit({
        type: 'server.turn.embedding',
        sessionId: ids[index]!,
        vector: [...vector],
        dim: vector.length,
        audioMs: pieces[index]!.endMs - pieces[index]!.startMs,
        speechMs,
      });
    };
    heard.forEach((vector, index) => {
      if (!vector) return;
      const piece = pieces[index]!;
      const rest = heard[index - 1]?.vector;
      if (piece.awaitsNextVoice && rest && carriesVoice(vector.vector)) {
        // Its label waits for the next turn; the line itself is already out.
        const latest = this.latestOpened.get(socket);
        this.closings.hold(
          socket,
          {
            own: vector.vector,
            rest,
            fallback:
              piece.awaitsNextVoice.fallback === 'own' ? vector.vector : rest,
            send: (chosen) => send(index, chosen, vector.speechMs),
          },
          latest !== session ? latest : undefined,
        );
        return;
      }
      if (carriesVoice(vector.vector)) {
        this.lastVoices.set(socket, vector.vector);
        // Only a voice this turn's own audio produced decides a held closing,
        // not the previous turn's voice an opening was handed.
        if (!piece.continuesPrevious) {
          this.closings.heard(socket, session, vector.vector);
        }
      }
      send(index, vector.vector, vector.speechMs);
    });
  }

  /**
   * Permission for one more final translation when an answer leaks a foreign
   * script, charged to the same per-user budget and model as a respelling.
   */
  private scriptRetryFor(session: TurnSession): ScriptRetry {
    return {
      label: `session=${session.sessionId}`,
      allow: () => {
        const model = FINAL_MODELS[0] ?? '';
        if (!this.budget.canSpend(session.userId, model)) return false;
        this.budget.spend(session.userId, model);
        return true;
      },
    };
  }

  /**
   * A reused speculation, given the one script check its final would have run.
   * Returns the same object when nothing was retried.
   */
  private async adopt(
    session: TurnSession,
    translated: TranslatedTurnText,
  ): Promise<TranslatedTurnText> {
    const translations = await this.pipeline.retryAdopted(
      translated,
      session.languages.recognition,
      {
        models: FINAL_MODELS,
        hints: session.hints,
        scriptRetry: this.scriptRetryFor(session),
      },
    );
    const changed = Object.entries(translations).some(
      ([code, text]) => translated.translations[code as LanguageCode] !== text,
    );
    return changed ? { ...translated, translations } : translated;
  }

  /**
   * Whether any of these lines would ask for a respelling at all: a display of
   * a Vietnamese transcript, a respeller on this host, and a foreign span the
   * translation does not already spell as heard. Synchronous, so the caller can
   * decide the turn's ordering before anything is awaited.
   */
  private wantsRespelling(
    session: TurnSession,
    pieces: readonly Pick<TranslatedTurnText, 'sourceText' | 'translations'>[],
  ): boolean {
    if (
      !session.repairDisplay ||
      !RESPELLS_LOANWORDS[session.languages.recognition]
    )
      return false;
    // Nothing about a respelling may end a turn, including deciding to ask.
    try {
      if (!this.pipeline.canRespellLoanwords()) return false;
      return pieces.some(
        (piece) =>
          unresolvedSpans(foreignSpans(piece.sourceText), piece.translations)
            .length > 0,
      );
    } catch {
      return false;
    }
  }

  /**
   * Guarded spellings for a final transcript's garbled foreign spans, learned
   * for the rest of the conversation as they are accepted.
   *
   * Asked only when {@link wantsRespelling} would, so "openai" or "interpol"
   * costs nothing. The model call is charged to the same budget as the block
   * retranslation, on the same model — and only once a respeller is known to
   * exist. Never rejects: whatever goes wrong here, the line is the one it
   * would have been without it.
   */
  private async respellingsFor(
    socket: StreamSocket,
    session: TurnSession,
    sourceText: string,
    translations: Partial<Record<LanguageCode, string>>,
  ): Promise<Respellings> {
    try {
      if (!this.wantsRespelling(session, [{ sourceText, translations }]))
        return {};
      const spans = unresolvedSpans(foreignSpans(sourceText), translations);
      // A translation in Latin letters when the turn has one, because it
      // attests a spelling letter for letter; a Han one only when it is all
      // there is, asked for with its renderings instead.
      const { spoken } = session.languages;
      const candidates = [
        ...(spoken === null ? [] : [spoken]),
        ...(Object.keys(translations) as LanguageCode[]),
      ].filter((code) => Boolean(translations[code]?.trim()));
      const language =
        candidates.find((code) => !isWrittenInHan(code)) ?? candidates[0];
      const translation = language && translations[language];
      if (!language || !translation) return {};

      const model = FINAL_MODELS[0] ?? '';
      if (!this.budget.canSpend(session.userId, model)) {
        this.logger.log(
          'loanword respelling skipped, translation budget spent',
        );
        return {};
      }
      this.budget.spend(session.userId, model);
      const proposals = await this.pipeline.respellLoanwords(
        sourceText,
        spans.map((span) => span.text),
        translation,
        isWrittenInHan(language),
      );
      const accepted = acceptRespellings(spans, proposals, translations);
      const count = Object.keys(accepted).length;
      // Learned only when the translation writes the spelling itself. One
      // accepted on a Han rendering is shown on this line and goes no further:
      // a hotword biases every later turn of the conversation, and that
      // rendering cannot prove which word of the translation it is.
      const learnable = Object.fromEntries(
        Object.entries(accepted).filter(([, spelling]) =>
          attestedInLetters(spelling, translations),
        ),
      );
      if (
        Object.keys(learnable).length > 0 &&
        this.registry.holds(socket, session)
      ) {
        this.context.learnSpellings(socket, learnable);
      }
      this.logger.log(
        `respell accepted=${count}/${spans.length} learned=${this.context.learnedTerms(socket).length}`,
      );
      return accepted;
    } catch (err) {
      this.logger.warn(
        `loanword respelling failed, the turn keeps its display: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
      return {};
    }
  }

  /**
   * The readable rendering of this turn's source text, or undefined to send none.
   *
   * Synchronous, and that is the entire change: this used to be a fire-and-
   * forget request to a reserve model that answered a median of 25.1s later —
   * never once inside 10s over 22 measured turns — and rewrote a line the reader
   * had long since moved past. The same job is a pure function over a string,
   * measured at a p95 of 0.2ms, so the line can simply arrive correct.
   *
   * Returning a value rather than emitting one is what keeps the display on the
   * SAME event as the transcript. Two emits are two frames, and the words-form
   * was visible in the first.
   */
  private displayFor(
    session: TurnSession,
    sourceText: string,
    /**
     * `sourceText` with punctuation and case restored, when the restorer ran in
     * time. Typeset in its place: the ITN reads numerals case-insensitively and
     * leaves marks alone, so the two compose.
     */
    restored: string | undefined,
    /** The turn's translations, which spell the names the restorer cannot. */
    translations: Partial<Record<LanguageCode, string>>,
    /** Guarded spellings for the turn's garbled foreign spans. */
    respellings: Respellings = {},
    /** Guarded corrections of the turn's words heard wrong. */
    corrections: readonly TranscriptCorrection[] = [],
  ): string | undefined {
    // The client's opt-in. Its name is now a misnomer — nothing repairs anything
    // — but renaming it is a breaking contract change, taken separately or not
    // at all. A client that did not ask still must not receive this.
    if (!session.repairDisplay) return undefined;
    return typesetTranscript(
      sourceText,
      restored === undefined
        ? undefined
        : adoptTranslatedCasing(restored, translations),
      session.languages.recognition,
      this.logger,
      respellings,
      corrections,
    );
  }

  /**
   * A turn's corrections less those its own translation contradicts
   * ({@link keepWhatTheTranslationSpelled}). Applied once, before the line is
   * typeset AND before the segment is remembered, so a block joined later keeps
   * exactly what its pieces showed.
   */
  private keepTranslatedSpellings(
    sourceText: string,
    corrections: readonly TranscriptCorrection[] | undefined,
    translations: Partial<Record<LanguageCode, string>>,
  ): TranscriptCorrection[] | undefined {
    if (!corrections?.length) return corrections === undefined ? undefined : [];
    const kept = keepWhatTheTranslationSpelled(
      sourceText,
      corrections,
      Object.values(translations).filter((text): text is string => !!text),
    );
    if (kept.length < corrections.length) {
      this.logger.log(
        `corrections refused by the translation: ${corrections.length - kept.length}/${corrections.length}`,
      );
    }
    return kept;
  }

  /**
   * Close turns whose client has stopped saying anything.
   *
   * Public so a spec can drive it without waiting on an interval. Only turns still
   * LISTENING are considered: one that is translating is doing work with a measured
   * tail of up to ~9s and closes itself, and cutting that off would throw away an
   * answer someone is waiting for.
   *
   * This exists because of the global ceiling. A stuck turn used to cost only the
   * socket that owned it; sharing a process-wide limit turns the same stuck turn into a
   * denial of service for every other client, and `/ws/translate` takes no
   * authentication.
   */
  sweepIdleTurns(now = Date.now()): number {
    let closed = 0;
    for (const { socket, session } of this.registry.entries()) {
      if (!session.isListening) continue;
      if (session.idleMs(now) < TURN_IDLE_TIMEOUT_MS) continue;

      this.logger.warn(
        `turn ${session.sessionId} idle for ${Math.round(session.idleMs(now) / 1000)}s; closing`,
      );
      // Recorded like every other termination path: the live preview may already have
      // spent requests on this turn.
      this.metrics.record(
        new TurnTimeline().toMetrics(
          session,
          session.buffered,
          false,
          'idle_timeout',
        ),
      );
      this.channelFor(socket, session).fail(
        'turn_abandoned',
        'The turn was closed after too long without audio',
      );
      this.close(socket, session, 'idle_timeout');
      closed += 1;
    }
    return closed;
  }

  onModuleDestroy(): void {
    if (this.idleSweep) clearInterval(this.idleSweep);
    this.idleSweep = null;
  }

  /**
   * Translate a run of this connection's finished segments again, as one text,
   * and answer with `server.block.translated`. Every request is answered — a
   * refusal with an empty `translations` — except on a socket that has gone;
   * see {@link BlockRetranslator} for the queueing and the budget.
   */
  retranslateBlock(
    socket: StreamSocket,
    segmentIds: string[],
    userId?: string,
  ): Promise<void> {
    return this.blocks.retranslate(socket, segmentIds, userId);
  }

  /**
   * The block's source text, restored as one text by the sidecar.
   *
   * Asked beside the block's translation; {@link typesetBlock} finishes it once
   * both are in.
   */
  private restoreBlock(block: SegmentBlock): Promise<string | undefined> {
    if (!block.restore) return Promise.resolve(undefined);
    return this.pipeline.restoreDisplay(
      block.sourceText,
      block.recognition,
      block.restore,
      BLOCK_RESTORE_BUDGET_MS,
    );
  }

  /**
   * A block's display: its restore with the translation's spelling of names,
   * typeset, or undefined to send none.
   *
   * Only a block the restorer answered is worth a display: each piece already
   * carries its own marks and numerals, so a block typeset without the restore
   * would be the ITN alone — fewer marks than the pieces it replaces.
   */
  private typesetBlock(
    block: SegmentBlock,
    restored: string | undefined,
    translations: Partial<Record<LanguageCode, string>>,
  ): string | undefined {
    if (restored === undefined) return this.unrestoredBlockDisplay(block);
    if (!restoreKeepsWords(block.sourceText, restored)) {
      this.logger.warn(
        'block display restore changed the words, the block keeps its pieces',
      );
      return this.unrestoredBlockDisplay(block);
    }
    const adopted = adoptTranslatedCasing(restored, translations);
    return (
      typesetTranscript(
        block.sourceText,
        adopted,
        block.recognition,
        this.logger,
        // The pieces' own accepted spellings and repairs, so a block typeset as
        // one keeps what each piece already showed rather than reverting it.
        block.respellings,
        block.corrections,
        // Undefined means "nothing changed", which is only true of the
        // recognizer's words: the pieces do not have recovered ones.
      ) ?? (block.seamRepaired ? adopted : undefined)
    );
  }

  /**
   * The display of a block no restore answered: none, except for words a seam
   * repair added to a language that has no restorer. English pieces already
   * carry the recognizer's marks, so nothing is lost by joining them.
   *
   * Not for a restored language whose restore failed: its pieces have marks and
   * this text has none, so a few recovered words would cost the whole block its
   * punctuation. The words are still in its translation.
   */
  private unrestoredBlockDisplay(block: SegmentBlock): string | undefined {
    if (!block.seamRepaired || !block.repairDisplay || block.restore) {
      return undefined;
    }
    return (
      typesetTranscript(
        block.sourceText,
        undefined,
        block.recognition,
        this.logger,
        block.respellings,
        block.corrections,
      ) ?? block.sourceText
    );
  }

  /** A second reading of the audio around a cut, for a block's seam repair. */
  private async readSeam(seam: BlockSeam): Promise<string> {
    const { text } = await this.pipeline.transcribe({
      audio: encodePcm16Wav({
        samples: seam.clip,
        sampleRate: seam.sampleRate,
        channels: 1,
      }),
      mimeType: 'audio/wav',
      language: seam.recognition,
    });
    return text;
  }

  private rememberSegment(
    socket: StreamSocket,
    session: TurnSession,
    segmentId: string,
    sourceText: string,
    {
      pauses,
      leadPause,
      corrections,
    }: {
      pauses?: number[];
      leadPause?: number;
      corrections?: readonly TranscriptCorrection[];
    },
    respellings: Respellings = {},
    /** Where the segment sits in the turn's audio, for a piece of one. */
    span?: { startMs: number; endMs: number },
  ): void {
    const restore = restoreRequestFor(
      session,
      undefined,
      this.context.learnedTerms(socket),
    );
    const seamEdges = SEAM_REPAIR_LANGUAGES.has(session.languages.recognition)
      ? session.buffered?.seamEdges(span?.startMs, span?.endMs)
      : undefined;
    this.finished.record(socket, segmentId, {
      ...(seamEdges ? { seamEdges } : {}),
      ...(session.repairDisplay ? { repairDisplay: true } : {}),
      ...(Object.keys(respellings).length > 0 ? { respellings } : {}),
      ...(corrections?.length ? { corrections } : {}),
      sourceText,
      recognition: session.languages.recognition,
      targets: session.languages.targets,
      ...(session.hints ? { hints: session.hints } : {}),
      ...(restore
        ? {
            restore: {
              ...restore,
              ...(pauses === undefined ? {} : { pauses }),
            },
          }
        : {}),
      ...(leadPause === undefined ? {} : { leadPause }),
    });
  }

  /**
   * File the client's own measurements for one of its turns.
   *
   * Two headline numbers — capture coverage and how far the translation drifts
   * behind the speaker — exist only on the client. This server cannot know when
   * someone began speaking, and it cannot know when a loudspeaker produced sound.
   *
   * The ownership check is the whole security of this path. A turn id is not a
   * capability and `/ws/translate` takes no authentication, so without it any
   * client could file rows against another client's turn by naming it. A refused
   * event is dropped in silence: telling a caller which ids exist would turn this
   * into an oracle for guessing them.
   */
  recordClientMetrics(socket: StreamSocket, metrics: ClientTurnMetrics): void {
    if (!this.registry.owns(socket, metrics.sessionId)) {
      this.logger.warn('rejected client metrics for an unowned turn');
      return;
    }
    // One row per turn, because that is all a client ever has to say about one. Without
    // this, a socket that legitimately owns a session id can file the same row without
    // limit, and each one costs a log line and a queued append — enough for a single
    // connection to drive disk and log growth at line rate on an endpoint that takes no
    // authentication.
    if (this.metricsFiled.has(metrics.sessionId)) return;
    this.rememberMetricsFiled(metrics.sessionId);

    this.metrics.recordClient(metrics);
  }

  /**
   * Session ids that have already filed a client row.
   *
   * Bounded and evicted oldest-first. A turn whose id has aged out could file a second
   * row, which is a far smaller problem than an unbounded set: `owns()` has already
   * established the socket's claim, and the id has to still be in that socket's recent
   * history for the check above to pass at all.
   */
  private rememberMetricsFiled(sessionId: string): void {
    this.metricsFiled.add(sessionId);
    while (this.metricsFiled.size > MAX_REMEMBERED_METRICS_ROWS) {
      const oldest = this.metricsFiled.values().next().value;
      if (oldest === undefined) break;
      this.metricsFiled.delete(oldest);
    }
  }

  /**
   * Hand a dropped socket's conversation to the socket that replaced it.
   *
   * A client reconnecting after a drop is the same conversation on a new
   * connection, and everything here that is about the CONVERSATION is keyed by
   * the socket that carried it: earlier turns for context, learned spellings,
   * decided languages, finished segments for a block retranslation, the last
   * voice heard and the source prior. Without this, every reconnect started a
   * conversation with no past, which on vi→en is the context the polisher was
   * measured to need.
   *
   * What is about the old socket's TURNS or its transport stays behind —
   * the registry, `latestOpened`, held closings, the LID slot — and the
   * disconnect that follows settles it. Only this process's own state moves;
   * nothing is sent to either socket.
   */
  adoptConversation(from: StreamSocket, to: StreamSocket): void {
    this.context.adopt(from, to);
    this.finished.adopt(from, to);
    const voice = this.lastVoices.get(from);
    if (voice && !this.lastVoices.has(to)) this.lastVoices.set(to, [...voice]);
    // The entry is copied; the `SourcePrior` inside it is shared. The old
    // socket is gone and never consults it again, so nothing can diverge.
    const prior = this.priors.get(from);
    if (prior && !this.priors.has(to)) this.priors.set(to, { ...prior });
    this.mismatchWatch.adopt(from, to);
  }

  /**
   * Drop the conversation history a disconnect kept, for a socket whose
   * reconnect window ran out (see `disconnect`'s `keepConversation`).
   */
  forgetConversation(socket: StreamSocket): void {
    this.context.forget(socket);
  }

  /**
   * Drop state for a socket that went away without ending its turns.
   *
   * `keepConversation` leaves the transcript history in place for a socket
   * that may yet be replaced by a reconnect; its turns are closed exactly as
   * they would be otherwise. The caller owns calling `forgetConversation`
   * once the window for a reconnect has passed.
   */
  disconnect(
    socket: StreamSocket,
    options?: { keepConversation?: boolean },
  ): void {
    // Recorded before the early return below, because a socket that left with no
    // turns open is exactly the one a late display repair is most likely to be
    // addressed to — the turn finished, the client closed the tab, and the model
    // is still typesetting.
    this.gone.add(socket);
    this.closings.drop(socket);
    this.lidAdmission.release(socket);
    // The conversation is over, so its transcript history has no reader left.
    // The `WeakMap` would release it anyway once the socket became garbage; this
    // is what makes the release prompt rather than eventual, and it is speech.
    if (!options?.keepConversation) this.context.forget(socket);
    // Every turn, not just one: a socket that drops mid-conversation may have
    // several open, and any left behind would keep its audio buffer alive with
    // nothing able to reach it again.
    const sessions = this.registry.closeAll(socket);
    for (const session of sessions) this.settle(session);
    if (sessions.length === 0) return;
    this.logger.log(
      `session.disconnect ${sessions.map((s) => s.sessionId).join(' ')}`,
    );
  }

  /**
   * The turn a client event is about.
   *
   * A missing id means an older client — the contract keeps those fields optional
   * so a tab loaded before they existed keeps working — and the fallback is the
   * socket's turn when it has exactly one. It deliberately does not guess when
   * several are open: routing audio into the wrong utterance corrupts it without
   * reporting anything, and any client that opens concurrent turns sends the id.
   */
  private resolve(
    socket: StreamSocket,
    sessionId?: string,
  ): TurnSession | undefined {
    return sessionId === undefined
      ? this.registry.only(socket)
      : this.registry.get(socket, sessionId);
  }

  /**
   * Speak a translated turn in every language it is voiced in.
   *
   * One language is today's turn exactly, its frames untagged unless the start
   * asked for `alsoTranslateInto` (see `TurnSession.tagsAudioLanguage`): an
   * extra the engine cannot voice leaves one language whose client still routes
   * audio by tag. Several are spoken by {@link speakEveryLanguage}: the
   * primary (`plan.spoken`) first, each extra once the primary's first audio
   * is out, every frame tagged with its `lang`.
   * The extras never fail the turn, and the turn holds its slot until the
   * slowest language is delivered.
   *
   * All languages draw on the turn's one `nextOutboundSequence()`, so frames of
   * different languages interleave in one numbering. That is harmless: the
   * client does not order playback by `frame.sequence`, and a meeting leg
   * renumbers each language's frames itself before relaying them.
   */
  private async speak(
    socket: StreamSocket,
    session: TurnSession,
    translated: TranslatedTurnText,
    timeline: TurnTimeline,
    /** Settles once the turn's final line is out; see `end()`. */
    afterLine: Promise<void> = Promise.resolve(),
  ): Promise<ClauseDelivery> {
    const { spoken } = session.languages;
    // A transcript-only turn has nothing to speak: it is done the way a turn
    // that asked for text only is.
    if (spoken === null) return this.textOnly(socket, session);
    // The languages the client did not mute. A muted primary hands the lead to
    // the first voiced extra rather than silencing the extras with it.
    const speaking = session.speakingLanguages;
    const primary = speaking.includes(spoken)
      ? spoken
      : (speaking[0] ?? spoken);
    if (speaking.length <= 1) {
      // One language, or none — a muted one still goes through `speakIn`, whose
      // clause path reports the turn as `voice_off` exactly as it always has.
      return this.speakIn(socket, session, translated, primary, {
        timeline,
        afterLine,
        ...(session.tagsAudioLanguage ? { lang: primary } : {}),
      });
    }
    return speakEveryLanguage({
      primary,
      extras: speaking.filter((language) => language !== primary),
      speakIn: (language, isPrimary, onFirstAudio) =>
        this.speakIn(socket, session, translated, language, {
          // The timeline measures the primary listener's experience only.
          timeline: isPrimary ? timeline : undefined,
          afterLine,
          lang: language,
          onFirstAudio,
        }),
      onExtraFailed: (language, err) =>
        this.logger.warn(
          `turn ${session.sessionId}: speech in ${language} failed, the turn goes on without it: ${err instanceof Error ? err.message : String(err)}`,
        ),
    });
  }

  /**
   * Speak a translated turn in one language: streamed whole when the backend
   * can stream, clause by clause when it cannot.
   *
   * The stream is opened only for a turn that wants audio and is still held;
   * everything else — voice off, a client already gone — goes through
   * `streamClauses`, which owns the ordering of those two checks and the reasons
   * they record. A backend without a stream (or a sidecar deployed before it
   * had one) lands there too, so either service can be upgraded first.
   *
   * A streamed turn counts as ONE synthesis unit in the timeline: the whole
   * text went to the backend in one request, whatever it did inside.
   *
   * An extra language (no `timeline`) is the primary's twin with one rule
   * changed: it never reports a failure to the client. A fault it meets is
   * thrown to {@link speakEveryLanguage}, which logs and drops it.
   */
  private async speakIn(
    socket: StreamSocket,
    session: TurnSession,
    translated: TranslatedTurnText,
    language: LanguageCode,
    how: SpeechLanguageOptions,
  ): Promise<ClauseDelivery> {
    const { timeline, lang, onFirstAudio } = how;
    // Only the primary carries a timeline. Only a turn that is voiced asks for
    // speech, so a voice-off turn reports no such stage.
    if (session.voiceOutput) timeline?.markStage('ttsRequested');
    const spokenText = translated.translations[language] ?? '';
    // This language's own setting where the client chose per language. The
    // declared target may still fall back to the session's single voice; any
    // other language only takes a voice named for it — `resolveLanguageVoice`.
    const spokenAs = session.voiceFor(language);
    const { voice } = spokenAs;
    let stream: TtsAudioStream | null = null;
    // Blank text has nothing to stream, and the sidecar refuses it: it takes the
    // clause path, which speaks zero clauses and completes, as it always has.
    const speakable = spokenText.trim() !== '';
    if (speakable && spokenAs.speak && this.registry.holds(socket, session)) {
      try {
        stream = await this.pipeline.synthesizeStream(
          {
            text: spokenText,
            language,
            voiceGender: spokenAs.gender,
            speed: spokenAs.speed,
            voice,
          },
          session.released,
        );
      } catch (err) {
        // Released while queued behind another turn's stream.
        if (err instanceof ProviderAbortedError) {
          return { stoppedBy: 'client_gone' };
        }
        if (err instanceof SpeechEngineBusyException) {
          timeline?.markClauses(1, 'stream');
          return this.engineBusy(session);
        }
        throw err;
      }
    }

    if (!stream) {
      const clauses = splitIntoClauses(spokenText);
      timeline?.markClauses(clauses.length, 'clauses');
      return this.streamClauses(socket, session, clauses, language, {
        ...how,
        voice,
      });
    }

    timeline?.markClauses(1, 'stream');
    const channel = this.channelFor(socket, session);
    return deliverStreamedSpeech({
      stream,
      sessionId: session.sessionId,
      emit: (frame) =>
        channel.emit({
          type: 'server.audio.frame',
          frame,
          ...(lang === undefined ? {} : { lang }),
        }),
      nextSequence: () => session.nextOutboundSequence(),
      stillWanted: () => this.registry.holds(socket, session),
      fail: (err) => this.pipeline.failSynthesis(err),
      onFirstAudio,
    });
  }

  /**
   * A turn that delivers no audio by design — text asked for only, or nothing
   * to translate into. The transcript has already gone out; the turn is done,
   * and it is done successfully. `voice_off` says so without pretending audio
   * was produced.
   */
  private textOnly(socket: StreamSocket, session: TurnSession): ClauseDelivery {
    if (!this.registry.holds(socket, session)) {
      return { stoppedBy: 'client_gone' };
    }
    return { stoppedBy: 'voice_off' };
  }

  /**
   * Synthesize each clause in turn, pushing its audio before starting the next.
   *
   * Sequential on purpose: measured on this machine, a clause's audio always
   * outlasts the time needed to synthesize the one after it, so the client
   * plays continuously while the server is still working. Synthesizing them all
   * up front would only delay the first sound.
   */
  private async streamClauses(
    socket: StreamSocket,
    session: TurnSession,
    clauses: string[],
    language: LanguageCode,
    how: SpeechLanguageOptions & { voice?: string },
  ): Promise<ClauseDelivery> {
    const { afterLine = Promise.resolve(), lang, onFirstAudio, voice } = how;
    // Only the primary language reports to the client; see `speakIn`.
    const isPrimary = how.timeline !== undefined;
    let firstAudioAt: number | undefined;
    let lastAudioAt: number | undefined;

    // The client asked for text only. Skipping here rather than muting on the
    // client is what makes it cheap: the sidecars serialize inference on shared
    // CPU, so synthesizing audio nobody will play takes the resource every other
    // turn in flight is waiting for — the same argument the loop below already
    // makes for a client that has left.
    //
    // Checked AFTER `holds`, not before. That check is the only in-turn signal
    // that the client is still there, so returning above it would file an
    // abandoned turn as completed and emit `ended` at a socket nobody holds.
    const spokenAs = session.voiceFor(language);
    if (!spokenAs.speak) return this.textOnly(socket, session);

    for (const clause of clauses) {
      // Checked every iteration: a client that left mid-turn must not keep the
      // CPU synthesizing clauses nobody will hear.
      if (!this.registry.holds(socket, session)) {
        return { firstAudioAt, lastAudioAt, stoppedBy: 'client_gone' };
      }

      let speech: SynthesizedSpeech;
      try {
        speech = await this.pipeline.synthesize({
          text: clause,
          language,
          voiceGender: spokenAs.gender,
          speed: spokenAs.speed,
          voice,
        });
      } catch (err) {
        if (err instanceof SpeechEngineBusyException) {
          return { firstAudioAt, lastAudioAt, ...this.engineBusy(session) };
        }
        throw err;
      }
      const pushed = pushSynthesizedWav(
        this.channelFor(socket, session),
        session,
        Buffer.from(speech.bytes),
        lang,
      );
      if (!pushed.ok) {
        // Reported once, then the turn's audio stops — the transcript already
        // went out, and every later clause would fail the same way.
        this.logger.error(
          `cannot frame ${speech.mimeType} output: ${pushed.detail}`,
        );
        // An extra language's audio stopping is not the turn's fault to report:
        // the primary listener's turn is going on.
        if (!isPrimary) {
          return { firstAudioAt, lastAudioAt, stoppedBy: 'unsupported_audio' };
        }
        // Never ahead of the line: the client forgets a turn on this error.
        await afterLine;
        this.channelFor(socket, session).fail(
          'unsupported_audio',
          `The configured TTS backend returns ${speech.mimeType}; the streaming path needs 16-bit PCM WAV`,
        );
        return { firstAudioAt, lastAudioAt, stoppedBy: 'unsupported_audio' };
      }
      if (firstAudioAt === undefined) {
        firstAudioAt = Date.now();
        onFirstAudio?.();
      }
      lastAudioAt = Date.now();
    }

    return { firstAudioAt, lastAudioAt };
  }

  /**
   * The speech engine was serving another turn in this language for longer than
   * this one could wait (a Vietnamese stream holds it for a whole turn). The
   * transcript has already gone out, so the turn ends without audio instead of
   * failing: losing the queue on a shared engine is not a fault of this turn.
   */
  private engineBusy(session: TurnSession): ClauseDelivery {
    this.logger.warn(
      `turn ${session.sessionId}: speech engine busy, ending without audio`,
    );
    return { stoppedBy: 'engine_busy' };
  }

  /**
   * Report a failed turn. The pipeline already maps provider faults onto HTTP
   * exceptions for the REST path, so their messages are reused rather than
   * re-derived — a client should not get a different explanation of the same
   * fault depending on which transport it used.
   */
  private reportTurnFailure(
    socket: StreamSocket,
    session: TurnSession,
    err: unknown,
  ): void {
    const message =
      err instanceof HttpException ? err.message : 'Translation failed';
    this.logger.error(
      `turn ${session.sessionId} failed: ${err instanceof Error ? err.message : String(err)}`,
    );
    // An empty transcript is still a failed turn on the wire, so a client
    // built before `detail` existed reads it exactly as before; a current one
    // says "nothing to translate" from the detail.
    this.channelFor(socket, session).fail(
      'turn_failed',
      message,
      err instanceof EmptyTranscriptException ? 'no_speech' : undefined,
    );
  }

  /**
   * Drop the turn, then say so.
   *
   * The order is the point: while the socket is still in the registry the turn
   * holds its buffer and `end()` will happily run the whole pipeline on it, so
   * a client told "ended" before the eviction can carry on using a turn the
   * server has already reported closed.
   */
  /**
   * Bill a turn that is leaving the registry.
   *
   * A turn whose every voiced language the client muted was never synthesized,
   * so it settles at the caption rate whatever admission priced it at. That
   * price had to be the upper bound: a two-way turn's language is not known
   * until it has been heard, and admission happens before the first frame. The
   * meter only ever LOWERS a turn's rate here, so this can undercharge nothing.
   *
   * A turn that speaks nothing for other reasons (a detect turn heard in its own
   * target) is left at the rate it opened with, as it always was.
   */
  private settle(session: TurnSession): void {
    const { spoken, targets } = session.languages;
    if (spoken !== null && session.speakingLanguages.length === 0) {
      this.meter.repriceTurn(
        session.sessionId,
        creditMultiplier({
          voiceOutput: false,
          extraTargets: Math.max(0, targets.length - 1),
        }),
      );
    }
    this.meter.turnEnded(session.sessionId);
  }

  private close(
    socket: StreamSocket,
    session: TurnSession,
    reason: string,
  ): void {
    // This turn only. Closing the socket's other turns here would end
    // conversations the client is still in the middle of.
    this.registry.close(socket, session.sessionId);
    // Every per-turn eviction comes through here, so this is where the turn's
    // audio is billed. Idempotent: a turn already settled is a no-op.
    this.settle(session);
    // A turn that ended without a transcript answers whoever waits on it now.
    this.context.closed(socket, session.sessionId);
    // A turn drained because credit ran out finished normally, but the client
    // must hear why the conversation is ending; a fault keeps its own reason.
    const creditStop = this.creditStops.get(session);
    const told =
      creditStop && (reason === 'completed' || reason === 'voice_off')
        ? creditStop
        : reason;
    // Bound to the session on purpose, and taken as an argument rather than
    // re-read from the registry: the eviction above has to happen first, so by
    // this point the registry can no longer name the turn that just ended.
    this.channelFor(socket, session).ended(told);
  }

  /**
   * End every turn of this socket that is still listening, through the
   * ordinary `end()`, because its credit ran out: what was already said is
   * still translated, spoken and saved. Further frames for these turns are
   * refused by the same `session_busy` path any ended turn uses.
   *
   * `run` wraps each end in the caller's attribution scope.
   */
  endAllForCredits(
    socket: StreamSocket,
    reason: CreditStopReason,
    run: (sessionId: string, work: () => Promise<void>) => Promise<void> = (
      _sessionId,
      work,
    ) => work(),
  ): void {
    for (const { socket: owner, session } of this.registry.entries()) {
      if (owner !== socket || !session.isListening) continue;
      this.creditStops.set(session, reason);
      void run(session.sessionId, () =>
        this.end(socket, session.sessionId),
      ).catch((err: unknown) =>
        this.logger.error(
          `ending turn ${session.sessionId} for ${reason} failed: ${err instanceof Error ? err.message : String(err)}`,
        ),
      );
    }
  }

  /**
   * A channel for this socket, naming the turn its events belong to.
   *
   * `turn` is omitted only for faults that belong to the connection rather than
   * to any turn — "send client.session.start first" is the whole set.
   */
  private channelFor(socket: StreamSocket, turn?: TurnRef): EventChannel {
    return new EventChannel(socket, this.logger, turn ?? null);
  }
}

/**
 * How long a continuation waits for the turn it continues to have a transcript.
 *
 * That turn's transcript is recorded once its translation is done — about a
 * second after the cut on the measured sessions — and a continuation shorter
 * than that is the only kind that can be kept waiting. Past this, it stands
 * alone rather than hold its own translation any longer.
 */
const PREDECESSOR_WAIT_MS = 1_500;

/** A speculation that was never sent: its turn closed while it waited to launch. */
class SpeculationNotLaunchedError extends Error {
  constructor() {
    super('turn closed before its speculation launched');
    this.name = 'SpeculationNotLaunchedError';
  }
}

/** The earlier speech one turn is translated against. */
interface Continuation {
  /** Finished utterances, oldest first; the continued one last when there is one. */
  context: string[];
  /** Whether the turn continues a forced cut AND the cut turn's text is known. */
  continuesCut: boolean;
  /** The cut turn's transcript, for the display restore's seam. */
  continued?: string;
  /** {@link context} with each utterance's language, for a turn decided later. */
  utterances: RecalledUtterance[];
  /** The language the cut turn was decided in, when it is known. */
  continuedLanguage?: LanguageCode;
}

/**
 * A continuation as a turn decided in `language` reads it: only earlier speech
 * in that language, and a cut it continues only if the cut turn was in it too.
 */
function continuationIn(
  continuation: Continuation,
  language: LanguageCode,
): Continuation {
  const sameCut =
    continuation.continuesCut && continuation.continuedLanguage === language;
  return {
    context: continuation.utterances
      .filter((utterance) => utterance.language === language)
      .map((utterance) => utterance.text),
    continuesCut: sameCut,
    ...(sameCut && continuation.continued !== undefined
      ? { continued: continuation.continued }
      : {}),
    utterances: continuation.utterances,
    ...(continuation.continuedLanguage === undefined
      ? {}
      : { continuedLanguage: continuation.continuedLanguage }),
  };
}

/**
 * `use` applied to a continuation, synchronously when it is already known.
 *
 * Almost every turn's continuation is in hand at once, and going through `then`
 * for those would push the request out by a tick for nothing.
 */
function afterContinuation<T>(
  pending: Continuation | Promise<Continuation>,
  use: (continuation: Continuation) => Promise<T>,
): Promise<T> {
  return pending instanceof Promise ? pending.then(use) : use(pending);
}

/** The source the client declared, or null when it asked for it to be detected. */
function declaredSource(session: TurnSession): LanguageCode | null {
  const { source } = session.languagePair;
  return source === AUTO_DETECT ? null : source;
}

/** The translation a turn speaks, or '' for a transcript-only turn. */
function spokenTextOf(
  session: TurnSession,
  translated: TranslatedTurnText,
): string {
  const { spoken } = session.languages;
  return spoken === null ? '' : (translated.translations[spoken] ?? '');
}

/**
 * A split turn read as one, for what still treats it as one: the spoken
 * translation, the metrics row, and the fallback's shape.
 *
 * Merges PER LANGUAGE: each target's joined text is that target's pieces, in
 * order, never one piece's rendering in one language beside another's in a
 * different one.
 */
function joinPieces(
  pieces: TranslatedPiece[],
  targets: readonly LanguageCode[],
): TranslatedTurnText {
  return {
    sourceText: pieces.map((piece) => piece.sourceText).join(' '),
    translations: Object.fromEntries(
      targets.map((target) => [
        target,
        pieces.map((piece) => piece.translations[target] ?? '').join(' '),
      ]),
    ),
  };
}

/**
 * Longest a turn waits for its split plan before being translated whole.
 *
 * The plan is a handful of parallel embeddings, measured at 40–170ms each on the
 * CPU sidecar. This only bites when the sidecar is queued behind other turns,
 * and then losing a label beats holding a sentence.
 */
const SPLIT_PLAN_DEADLINE_MS = 600;

/** `promise`, or null if it has not settled within `ms`. */
function withDeadline<T>(
  promise: Promise<T | null>,
  ms: number,
): Promise<T | null> {
  let timer: NodeJS.Timeout | undefined;
  const expired = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), ms);
  });
  return Promise.race([promise, expired]).finally(() => clearTimeout(timer));
}

/**
 * A detect turn's decision: any identifiable language, translated into the
 * target unless it turns out to be the target.
 *
 * Read, until the turn says otherwise, as the first candidate that is not the
 * target: a speaker who picked a language to hear most likely speaks another.
 */
function detectDecision(target: LanguageCode): TurnLanguageDecision {
  const candidates = [...IDENTIFIABLE_LANGUAGES];
  const initial =
    candidates.find((language) => language !== target) ?? candidates[0];
  if (initial === undefined) {
    throw new Error('No language can be identified');
  }
  return new TurnLanguageDecision('detect', candidates, initial, (language) =>
    planDetectTurn(target, language),
  );
}

/**
 * A two-way turn's decision: either side of the pair, read as the declared
 * source until the turn says otherwise.
 */
function twoWayDecision(pair: LanguagePair): TurnLanguageDecision {
  const conversation = pairLanguages(pair);
  return new TurnLanguageDecision(
    'two-way',
    conversation,
    pair.source,
    (language) => planTurnLanguages(conversation, [language]),
  );
}

/**
 * Whether a vector says anything about a voice. The sidecar answers silence with
 * zeros, and a zero vector would compare as identical to everything.
 */
function carriesVoice(vector: readonly number[]): boolean {
  return vector.some((value) => value !== 0);
}

/**
 * Counts describing where a turn's final source text came from. The split
 * reports the joined pieces, which is what the line on screen carries.
 */
function finalSourceOf(
  session: TurnSession,
  audio: TurnAudio,
  translated: TranslatedTurnText,
  split: { pieces: readonly { sourceText: string }[] } | null,
  vector: unknown,
  timeline: TurnTimeline,
): FinalSourceDiagnostics {
  const text = split
    ? split.pieces.map((piece) => piece.sourceText).join(' ')
    : translated.sourceText;
  const src: FinalSourceDiagnostics['src'] =
    split || vector
      ? 'split'
      : timeline.reusedSpeculation
        ? 'speculation'
        : 'fresh';
  return {
    src,
    bytes: audio.byteLength,
    ...(src === 'speculation' && session.speculationAtBytes !== null
      ? { specAtBytes: session.speculationAtBytes }
      : {}),
    chars: text.length,
    words: text.trim().split(/\s+/).filter(Boolean).length,
    ...(translated.speechMs === undefined
      ? {}
      : { speechMs: translated.speechMs }),
  };
}

/** `vi:off,en:on` — which languages a start muted, for the start log line. */
function spokenFlags(
  voiceByLanguage: NonNullable<SessionOptions['voiceByLanguage']>,
): string {
  return Object.entries(voiceByLanguage)
    .filter(([, entry]) => entry?.speak !== undefined)
    .map(([language, entry]) => `${language}:${entry?.speak ? 'on' : 'off'}`)
    .join(',');
}
