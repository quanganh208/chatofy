import type { LanguageCode } from '@chatofy/types';

/**
 * Plays translated speech as it arrives, chunk by chunk.
 *
 * The server sends ~200ms of raw PCM per frame and starts sending before the
 * whole turn is synthesized — that is the point of the streaming path. Playing
 * each chunk with `new Audio()` would insert a gap at every seam. Instead each
 * chunk is scheduled on the Web Audio clock at the exact moment the previous
 * one ends, which is sample-accurate and inaudible.
 *
 * Measured server-side, a clause's audio always outlasts the time needed to
 * synthesize the clause after it, so the queue stays ahead of playback and the
 * turn is heard as one continuous utterance.
 *
 * That measurement was taken with exactly ONE turn in flight, which is the thing
 * concurrent turns remove. With several turns sharing the sidecars, a clause can
 * finish playing before the next one has been synthesized, so the queue really
 * does run dry mid-turn. That is why every chunk now carries the turn it belongs
 * to and drain is reported per turn: a queue-level "empty" signal cannot tell
 * "turn A finished" from "turn A starved half way through", and a caller reading
 * the second as the first releases the next turn early and then plays the rest of
 * A behind it. Whether a turn is actually over is the caller's knowledge, not
 * this class's.
 */

/**
 * Cushion before the first chunk starts, absorbing jitter between socket
 * frames. Small enough not to register as delay, large enough that a late frame
 * does not underrun the clock.
 */
const START_CUSHION_S = 0.06;

/**
 * Cushion once a turn has run dry more than once.
 *
 * One dry spell is usually the pause between two clauses, and resuming at once
 * is right. A second means synthesis is slower than playback: resuming on 60 ms
 * would run dry again at the next chunk and be heard as a stutter all the way
 * through the sentence. Waiting longer turns that into an occasional pause.
 */
const STARVED_CUSHION_S = 0.5;

/**
 * Silence after which a chunk starts new speech rather than resuming late.
 *
 * The turn key alone cannot tell: a meeting keys every sentence of one speaker
 * the same, so without this each new sentence would count as another dry spell.
 */
const NEW_SPEECH_IDLE_S = 1.5;

/**
 * Start cushion for a meeting listener.
 *
 * A meeting turn is synthesized in two languages at once and reaches the
 * listener through one more hop, while the Vietnamese stream leads playback by
 * only 100-200 ms: a short stall was heard as a hole in the sentence. Replaying
 * 20 recorded Vietnamese turns, 250, 350 and 400 ms each left 4 with a hole and
 * 500 ms left 1, whose synthesis was slower than playback throughout.
 */
export const MEETING_START_CUSHION_S = 0.5;

/**
 * How long to wait after a turn's last source ends before reporting it empty.
 *
 * Chunks finish one at a time and the next socket frame usually arrives in the
 * same tick, so announcing immediately would report a turn drained between two
 * halves of the same sentence.
 */
const DRAIN_SETTLE_MS = 60;

/**
 * Where a chunk's samples go: one node for everything, or a node chosen per
 * chunk by the language it is in — the web page keeps a volume per language,
 * and a frame's `lang` is the only place it learns which one a reply is in.
 */
export type PlaybackDestination = AudioNode | ((lang?: LanguageCode) => AudioNode);

export class PcmPlaybackQueue {
  /** Web Audio time at which the next chunk should begin. */
  private nextStartTime = 0;
  /** The turn the last chunk belonged to, and how often its current speech has run dry. */
  private currentTurn: string | null = null;
  private dryCount = 0;
  /** Live sources per turn, so "is this turn still sounding" is answerable. */
  private readonly sources = new Map<string, Set<AudioBufferSourceNode>>();
  private readonly drainTimers = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(
    private readonly context: AudioContext,
    /**
     * Called once a turn's queued chunks have all finished playing.
     *
     * "Finished playing" only. It does NOT mean the turn is over — more audio for
     * it may still be in flight. The caller decides what to make of that by
     * combining it with whether the server has closed the turn.
     */
    private readonly onTurnDrained: (turnKey: string) => void = () => {},
    /**
     * Where the samples go. The loudspeakers unless told otherwise.
     *
     * The extension's outbound leg speaks the user's translation to the
     * OTHER participants, which means the samples have to land in the node
     * feeding the meeting's outgoing track rather than in this machine's output.
     * Scheduling is identical either way, and a second copy of it is what this
     * parameter exists to avoid.
     */
    private readonly destination: PlaybackDestination = context.destination,
    /** Audio held back before speech starts; see {@link MEETING_START_CUSHION_S}. */
    private readonly startCushionS: number = START_CUSHION_S,
  ) {}

  /** True while any turn has audio queued or playing. */
  get isPlaying(): boolean {
    for (const set of this.sources.values()) {
      if (set.size > 0) return true;
    }
    return false;
  }

  /** True while this particular turn has audio queued or playing. */
  isPlayingTurn(turnKey: string): boolean {
    return (this.sources.get(turnKey)?.size ?? 0) > 0;
  }

  /**
   * Queue one chunk of mono PCM16 to play after everything already queued.
   *
   * `turnKey` names the turn the chunk belongs to. Chunks still play in the order
   * they are enqueued: putting them in the right order is the caller's job, and
   * doing it here would need knowledge of turn boundaries this class does not have.
   */
  enqueue(turnKey: string, samples: Int16Array, sampleRate: number, lang?: LanguageCode): void {
    if (samples.length === 0) return;

    const buffer = this.context.createBuffer(1, samples.length, sampleRate);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) channel[i] = samples[i]! / 0x8000;

    const source = this.context.createBufferSource();
    source.buffer = buffer;
    // One schedule whichever node a chunk lands in: two languages routed to two
    // gain stages still play one after the other, never on top of each other.
    source.connect(
      typeof this.destination === 'function' ? this.destination(lang) : this.destination,
    );

    // Restart the clock whenever the queue has run dry, otherwise a stale
    // `nextStartTime` in the past makes the browser play the chunk immediately
    // and every later chunk overlaps it.
    const now = this.context.currentTime;
    const resuming = turnKey === this.currentTurn && now - this.nextStartTime < NEW_SPEECH_IDLE_S;
    if (!resuming) {
      this.currentTurn = turnKey;
      this.dryCount = 0;
    }
    // `<=`, because a context that has just been created still reads 0, the same
    // as an untouched schedule: the first speech in it must get its cushion too.
    if (this.nextStartTime <= now) {
      if (resuming) this.dryCount += 1;
      this.nextStartTime = now + (this.dryCount > 1 ? STARVED_CUSHION_S : this.startCushionS);
    }

    source.start(this.nextStartTime);
    this.nextStartTime += buffer.duration;

    // A chunk arriving for a turn with a drain report pending means the turn is
    // sounding again, so that report is stale and must not fire.
    this.clearDrainTimer(turnKey);

    let set = this.sources.get(turnKey);
    if (!set) {
      set = new Set();
      this.sources.set(turnKey, set);
    }
    set.add(source);

    source.onended = () => {
      set.delete(source);
      this.scheduleDrainCheck(turnKey);
    };
  }

  /** Stop and forget everything queued, for every turn. */
  stop(): void {
    for (const set of this.sources.values()) {
      for (const source of set) this.halt(source);
      set.clear();
    }
    this.sources.clear();
    this.nextStartTime = 0;
    this.currentTurn = null;
    for (const key of [...this.drainTimers.keys()]) this.clearDrainTimer(key);
  }

  /**
   * Stop and forget one turn's audio, leaving the others alone.
   *
   * For a turn abandoned while it still has audio queued — dropped at the backlog
   * ceiling above all.
   *
   * The schedule is rewound only when nothing is left to play. Chunks belonging to
   * other turns keep the start times they were given, so moving the clock back under
   * them would overlap them; but when the halted turn owned the tail of the schedule —
   * which it does whenever it was the one sounding — leaving `nextStartTime` out in the
   * future would make the next turn wait through the dead air of a turn nobody is
   * listening to any more.
   */
  stopTurn(turnKey: string): void {
    const set = this.sources.get(turnKey);
    if (!set) return;
    for (const source of set) this.halt(source);
    set.clear();
    this.sources.delete(turnKey);
    this.clearDrainTimer(turnKey);
    if (!this.isPlaying) this.nextStartTime = 0;
  }

  private halt(source: AudioBufferSourceNode): void {
    source.onended = null;
    try {
      source.stop();
    } catch {
      /* never started, or already finished */
    }
  }

  private clearDrainTimer(turnKey: string): void {
    const timer = this.drainTimers.get(turnKey);
    if (timer) clearTimeout(timer);
    this.drainTimers.delete(turnKey);
  }

  private scheduleDrainCheck(turnKey: string): void {
    this.clearDrainTimer(turnKey);
    this.drainTimers.set(
      turnKey,
      setTimeout(() => {
        this.drainTimers.delete(turnKey);
        if ((this.sources.get(turnKey)?.size ?? 0) === 0) {
          this.sources.delete(turnKey);
          this.onTurnDrained(turnKey);
        }
      }, DRAIN_SETTLE_MS),
    );
  }
}
