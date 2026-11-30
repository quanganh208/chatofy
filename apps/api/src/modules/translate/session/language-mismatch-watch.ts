import {
  AUTO_DETECT,
  canIdentify,
  languagePairOf,
  type LanguageCode,
  type LanguagePair,
  type SessionOptions,
} from '@chatofy/types';
import type { HeardLanguage, LanguageMode } from './turn-language-decision';
import { LID_CONFIDENT_AT } from './turn-tuning';

/**
 * Speech a turn needs before its identification counts towards the hint, in
 * the identifier's own units (`lidSpeechMs`), and the Silero floor the check
 * asks the sidecar for so a shorter turn is answered without identifying at
 * all.
 *
 * Short turns are where identification is weak: on the bake-off
 * (`benchmarks/lid/results/conv-r4-v5`, real turns) Vietnamese under 1.5 s of
 * speech was identified right 61.7% of the time, while turns of 1.5 s and more
 * were 98.3% (vi) and 97.9% (en). Two seconds keeps a margin above that bucket
 * edge, and a meeting's turns are mostly longer anyway.
 */
export const MISMATCH_MIN_SPEECH_MS = 2_000;

/**
 * Consecutive confident turns in the pair's target before the hint is sent.
 * At ~2% error per long turn, and only counting turns at or above
 * `LID_CONFIDENT_AT`, three wrong in a row on a right pair is vanishingly rare.
 */
export const MISMATCH_STREAK = 3;

/**
 * Identified turns per connection and pair after which the watch gives up
 * without a hint. A wrong pair is a mistake made at the start, and it shows on
 * the first few long turns; a pair that went this many without three
 * mismatches in a row is the right one, and every further check would be an
 * identification the sidecar runs for nothing.
 */
export const MISMATCH_MAX_CHECKS = 20;

/**
 * Checks running at once in this process. Each is one extra identification on
 * the speech sidecar (a whole recognition on a sidecar that predates
 * identify-only), which refuses rather than queues once its lanes are full, so
 * the hint may hold at most one lane and never compete with turns for more.
 * A turn that finds the slot taken is simply not checked.
 */
export const MISMATCH_MAX_IN_FLIGHT = 1;

/**
 * The pair a start's turns are watched on, or null when the hint does not
 * apply: not asked for, an undeclared source, a two-way session (which already
 * identifies every turn), or a pair the shipped identifier cannot tell apart
 * (any Chinese side).
 */
export function watchedPair(
  options: Pick<
    SessionOptions,
    'languagePair' | 'twoWay' | 'languageMismatchHint'
  >,
  mode: LanguageMode,
): LanguagePair | null {
  if (options.languageMismatchHint !== true) return null;
  if (mode !== 'declared' || options.twoWay === true) return null;
  const { source, target } = options.languagePair;
  if (source === AUTO_DETECT) return null;
  // `twoWay: true` asks whether the identifier can choose between the two sides.
  if (!canIdentify(options.languagePair, true)) return null;
  return languagePairOf(source, target);
}

/**
 * The evidence on one connection's declared pair: a run of turns confidently
 * in the pair's target. Pure; {@link LanguageMismatchWatch} feeds it.
 */
export class MismatchStreak {
  private streak = 0;
  private checks = 0;
  private finished = false;

  constructor(readonly pair: LanguagePair) {}

  /** Whether another turn is worth identifying. */
  get open(): boolean {
    return !this.finished && this.checks < MISMATCH_MAX_CHECKS;
  }

  /**
   * One finished turn's identification. Returns the detected language on the
   * turn that completes the streak, once; null otherwise.
   *
   * An answer that identified nothing (busy, gated under the floor, or a
   * language outside the pair) and a turn too short to trust are no evidence
   * either way: they neither extend nor break the run. Anything else that is
   * not a confident target — the source at any confidence, or the target below
   * `LID_CONFIDENT_AT` — breaks it.
   */
  observe(heard: HeardLanguage | null): LanguageCode | null {
    if (!this.open || heard === null || heard.confidence === null) return null;
    const { source, target } = this.pair;
    if (heard.language !== source && heard.language !== target) return null;
    // A sidecar that reports no measure was still gated on Silero speech at
    // the same floor, so an answer that came back identified is long enough.
    if ((heard.speechMs ?? MISMATCH_MIN_SPEECH_MS) < MISMATCH_MIN_SPEECH_MS)
      return null;
    this.checks += 1;
    if (heard.language === target && heard.confidence >= LID_CONFIDENT_AT) {
      this.streak += 1;
      if (this.streak >= MISMATCH_STREAK) {
        this.finished = true;
        return target;
      }
      return null;
    }
    this.streak = 0;
    return null;
  }
}

/** What a watch needs from the service that owns it. */
export interface LanguageMismatchWatchDeps<Socket> {
  /**
   * Identify a finished turn among the pair's two languages. Its own
   * identification, never the turn's: the turn's declared decode stays exactly as
   * it was. Rejections are caught by the watch.
   */
  identify(audio: Buffer, pair: LanguagePair): Promise<HeardLanguage | null>;
  /** What the STT engine can identify right now; null when not known. */
  identifiable(): readonly LanguageCode[] | null;
  /** The streak completed: tell the client. Called at most once per connection and pair. */
  notify(socket: Socket, pair: LanguagePair, detected: LanguageCode): void;
  /** Whether the client on `socket` has gone; a gone socket is told nothing. */
  isGone(socket: Socket): boolean;
  /** A check failed; logged, never surfaced to the turn. */
  onError(err: unknown): void;
}

interface WatchState {
  streak: MismatchStreak;
  inFlight: boolean;
}

/**
 * Watches the finished turns of declared sessions that asked for the hint, and
 * tells the client once their audio keeps coming back in the other language.
 *
 * Off the turn's critical path by construction: `check` is called after the
 * turn's line is out (or, for a turn the declared recognizer decoded to
 * nothing, after its failure was sent), returns at once, and the
 * identification it starts is a separate identification the turn never waits
 * on. Both kinds of turn are evidence on the same terms: an empty decode says
 * nothing about the language by itself, so it is the identification alone that
 * extends or breaks the run, exactly as for a decoded turn. Bounded three ways: only turns
 * with at least {@link MISMATCH_MIN_SPEECH_MS} of audio, one check per
 * connection at a time and {@link MISMATCH_MAX_IN_FLIGHT} in the process, and
 * none once the hint was sent or {@link MISMATCH_MAX_CHECKS} were spent.
 */
export class LanguageMismatchWatch<Socket extends object> {
  private readonly states = new WeakMap<Socket, WatchState>();
  private inFlight = 0;

  constructor(private readonly deps: LanguageMismatchWatchDeps<Socket>) {}

  /**
   * Consider one finished turn. `audioSeconds` is the turn's buffered length,
   * an upper bound on its speech, so a short turn costs nothing at all;
   * `wav` is only built for a turn that will be checked.
   */
  check(
    socket: Socket,
    pair: LanguagePair,
    audioSeconds: number,
    wav: () => Buffer,
  ): void {
    if (audioSeconds * 1000 < MISMATCH_MIN_SPEECH_MS) return;
    const state = this.stateFor(socket, pair);
    if (!state.streak.open || state.inFlight) return;
    if (this.inFlight >= MISMATCH_MAX_IN_FLIGHT) return;
    const identifiable = this.deps.identifiable();
    if (
      identifiable === null ||
      !identifiable.includes(pair.source) ||
      !identifiable.includes(pair.target)
    ) {
      return;
    }

    state.inFlight = true;
    this.inFlight += 1;
    void this.run(socket, state, wav);
  }

  /** Carry a dropped connection's evidence to the one that replaced it. */
  adopt(from: Socket, to: Socket): void {
    const state = this.states.get(from);
    if (state && !this.states.has(to)) {
      this.states.set(to, { streak: state.streak, inFlight: false });
    }
  }

  private async run(
    socket: Socket,
    state: WatchState,
    wav: () => Buffer,
  ): Promise<void> {
    const { pair } = state.streak;
    try {
      const heard = await this.deps.identify(wav(), pair);
      const detected = state.streak.observe(heard);
      if (detected !== null && !this.deps.isGone(socket)) {
        this.deps.notify(socket, pair, detected);
      }
    } catch (err) {
      this.deps.onError(err);
    } finally {
      state.inFlight = false;
      this.inFlight -= 1;
    }
  }

  /** This connection's state for `pair`; a different pair starts afresh. */
  private stateFor(socket: Socket, pair: LanguagePair): WatchState {
    const held = this.states.get(socket);
    if (
      held &&
      held.streak.pair.source === pair.source &&
      held.streak.pair.target === pair.target
    ) {
      return held;
    }
    // A check still running for the old pair keeps its own state object and
    // releases its slot on it; the new pair's evidence starts clean.
    const fresh: WatchState = {
      streak: new MismatchStreak(pair),
      inFlight: false,
    };
    this.states.set(socket, fresh);
    return fresh;
  }
}
