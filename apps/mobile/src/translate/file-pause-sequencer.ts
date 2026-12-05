/**
 * Pauses and resumes the recording file one native call at a time, converging on the
 * state asked for LAST. A quick Pause→Resume must not leave the file paused while the
 * conversation listens: each step runs after the previous one settled and compares
 * the latest request with what it last applied itself, not with the recorder's own
 * flag, which may not have flipped yet.
 *
 * Pure, so the sequencing is tested without a recorder.
 */

/** The part of a recorder this needs. */
export interface PausableFile {
  pause(): Promise<void>;
  resume(): Promise<void>;
}

export class FilePauseSequencer {
  private wantPaused = false;
  /** The file the applied state belongs to: a new run's recorder starts unpaused. */
  private appliedTo: PausableFile | null = null;
  private appliedPaused = false;
  private queue: Promise<void> = Promise.resolve();

  private readonly file: () => PausableFile | null;
  private readonly log: (message: string) => void;

  /**
   * @param file The recorder writing the current run's file, or null without one.
   * @param log Where a refused call is reported; the conversation goes on regardless.
   */
  constructor(file: () => PausableFile | null, log: (message: string) => void) {
    this.file = file;
    this.log = log;
  }

  /** Asks for the file paused or running; settles once every earlier request has. */
  request(paused: boolean): Promise<void> {
    this.wantPaused = paused;
    const run = this.queue.then(() => this.reconcile());
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async reconcile(): Promise<void> {
    const file = this.file();
    if (!file) return;
    if (file !== this.appliedTo) {
      this.appliedTo = file;
      this.appliedPaused = false;
    }
    const next = this.wantPaused;
    if (next === this.appliedPaused) return;
    try {
      await (next ? file.pause() : file.resume());
      this.appliedPaused = next;
    } catch (err) {
      this.log(`[translate] recording not ${next ? 'paused' : 'resumed'}: ${String(err)}`);
    }
  }
}
