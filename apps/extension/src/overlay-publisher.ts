import type { SessionLanguagePair } from '@chatofy/types';
import type { CaptureStatus, LanguageMismatchHint, OverlayState, TranscriptLine } from './messages';

/** The error slots the worker writes; the others belong to the offscreen document. */
export type WorkerErrorSlot = 'capture' | 'relay';

const pairKey = (pair: SessionLanguagePair) => `${pair.source}:${pair.target}`;

/** Newest lines last, bounded — the overlay is a window, not a transcript archive. */
export const MAX_OVERLAY_LINES = 40;

export interface OverlayPublisherDeps {
  /** Push a render to one tab. Must not reject; a tab with no listener is normal. */
  render: (tabId: number, state: OverlayState) => void;
  /**
   * Rebuild the context-menu title.
   *
   * Called on every publish, before the tab check, because a state change still
   * renames the menu item when there is no tab to render into.
   */
  refreshMenuTitle: () => void;
  /**
   * Whether the tab being rendered to carries the microphone patch.
   *
   * Asked at publish time rather than stored, so the answer cannot go stale
   * between a tab being patched and the next push. Undefined when nothing is
   * being captured, which the overlay reads as "not known yet" rather than "no".
   */
  patchedFor: (tabId: number | null) => boolean | undefined;
  /** The clock `capturingSince` is read from. `Date.now` unless a test injects one. */
  now?: () => number;
}

/**
 * The last state pushed to the overlay, and the decorations every push carries.
 *
 * Held rather than recomputed because a content script that loads late asks for
 * it — the `query` message answers from here. The decorations (`shortcut`,
 * `settings`, `signedIn`, `patched`) are set by the worker as it learns them and re-applied
 * to every state, so a caller that only knows about transcript lines cannot
 * accidentally drop the shortcut hint someone in a toolbar-less call window
 * needs to stop.
 */
export class OverlayPublisher {
  private state: OverlayState = { capturing: false, lines: [], outbound: 'off', errors: {} };
  private shortcut: string | undefined;
  private settings: OverlayState['settings'];
  private signedIn: boolean | undefined;
  private microphone: PermissionState | undefined;
  /** The language-mismatch hint on screen, while its capture runs. */
  private mismatch: LanguageMismatchHint | undefined;
  /**
   * Pairs whose hint the reader dismissed in this capture. Kept across a
   * reopen, which is the same call to the reader; a new capture starts clean.
   */
  private readonly dismissedMismatch = new Set<string>();
  private target: number | null = null;
  /** See `markCaptureUnknown`. False in the normal case: this worker started the capture. */
  private captureUnknown = false;
  private known: Promise<void> = Promise.resolve();
  /** See `capturingSince` on `OverlayState`. Undefined while not known. */
  private startedAt: number | undefined;
  /**
   * Set with `markCaptureUnknown`: a capture this worker finds running began
   * before it did, so the rising edge it is about to see is not the start.
   * Cleared once nothing is capturing.
   */
  private startUnknown = false;
  /**
   * The start of a capture being reopened, handed to the reopened one's rising
   * edge. Null when no reopen is under way. `since` may itself be undefined: a
   * reopened capture whose start was not known stays not known.
   */
  private carriedStart: { since: number | undefined } | null = null;
  private resolveKnown: () => void = () => undefined;

  constructor(private readonly deps: OverlayPublisherDeps) {}

  /**
   * What a late-loading content script or the popup gets when it asks.
   *
   * Decorated with the hints as they are NOW, not as they were at the last
   * publish. A restarted worker learns whether it is signed in, and its shortcut
   * and settings, without publishing anything — so the held state still carries
   * none of them, and a reload of the last captured tab would be answered with a
   * Start for someone who is signed out.
   */
  get current(): OverlayState {
    return {
      ...this.state,
      shortcut: this.shortcut,
      settings: this.settings,
      signedIn: this.signedIn,
      ...this.decorations(),
    };
  }

  /** The decorations that are absent rather than undefined when there is nothing to say. */
  private decorations(): Pick<OverlayState, 'languageMismatch' | 'microphone'> {
    const extra: Pick<OverlayState, 'languageMismatch' | 'microphone'> = {};
    if (this.microphone !== undefined) extra.microphone = this.microphone;
    // A hint is about the capture that heard it, and goes when that capture stops.
    if (this.mismatch && this.state.capturing) extra.languageMismatch = this.mismatch;
    return extra;
  }

  get capturing(): boolean {
    return this.state.capturing;
  }

  get lines(): TranscriptLine[] {
    return this.state.lines;
  }

  /**
   * The tab renders go to, or null when nothing is being captured.
   *
   * Set by the worker rather than tracked here: which tab is captured is a
   * capture decision, and this class only needs to know where to send.
   */
  setTarget(tabId: number | null): void {
    this.target = tabId;
  }

  setShortcut(shortcut: string | undefined): void {
    this.shortcut = shortcut;
  }

  setSettings(settings: OverlayState['settings']): void {
    this.settings = settings;
  }

  setSignedIn(signedIn: boolean | undefined): void {
    this.signedIn = signedIn;
  }

  setMicrophone(state: PermissionState | undefined): void {
    this.microphone = state;
  }

  /**
   * The server's hint that the meeting seems to be in its pair's other
   * language. Shown, and published, only when it is about the pair the capture
   * runs on now and the reader has not already seen it: the server says it at
   * most once per connection, and a reopen or reconnect is a new connection,
   * so a repeat for a pair on screen or dismissed is ignored here. Never acted
   * on — switching is the reader's call.
   */
  offerMismatch(hint: LanguageMismatchHint, capturePair: SessionLanguagePair | undefined): void {
    if (!this.state.capturing || !capturePair) return;
    const key = pairKey(hint.languagePair);
    if (key !== pairKey(capturePair) || this.dismissedMismatch.has(key)) return;
    if (this.mismatch && pairKey(this.mismatch.languagePair) === key) return;
    this.mismatch = hint;
    this.republish();
  }

  /** The reader said no: gone, and not shown again for this pair in this capture. */
  dismissMismatch(): void {
    if (!this.mismatch) return;
    this.dismissedMismatch.add(pairKey(this.mismatch.languagePair));
    this.mismatch = undefined;
    this.republish();
  }

  /** The capture is moving to another pair, which the hint was not about. Publishes nothing. */
  clearMismatch(): void {
    this.mismatch = undefined;
  }

  /**
   * Re-send the state already held, after a decoration changed.
   *
   * `once` rides on this render only and is never stored: `expand` opens the
   * panel when the worker sends it, and a later push carrying it again would
   * reopen a panel the reader had since collapsed.
   */
  republish(once: Pick<OverlayState, 'expand'> = {}): void {
    this.publish(this.state, once);
  }

  /**
   * Say that whether a capture is running is not known yet.
   *
   * Set when the worker restarts and finds an offscreen document already there:
   * that document holds the audio graph and outlives this worker, so a capture
   * may well be running, and nothing in `storage.session` records it. The worker
   * asks the document, and until the answer arrives this publisher must not
   * assert the thing it does not know.
   *
   * Without this the repair is best-effort in the wrong direction. Several paths
   * publish during that window — a settings write, a tab update, a failure inside
   * the worker's own start-up — and every one of them would render
   * `capturing: false` into a meeting that is still being recorded. Suppressing
   * them makes the unknown state fail safe: the indicator stays as it is until
   * something authoritative says otherwise.
   */
  markCaptureUnknown(): void {
    if (this.captureUnknown) return;
    this.captureUnknown = true;
    this.startUnknown = true;
    this.known = new Promise((resolve) => {
      this.resolveKnown = resolve;
    });
  }

  /**
   * Resolves once the answer is in — or immediately, when it never left.
   *
   * The suppression in `publish` protects renders the worker pushes. It does not
   * protect the one a content script PULLS: a `query` is answered from the held
   * state directly, so a page loading inside the unknown window would be handed
   * `capturing: false` and hide the indicator on a meeting still being recorded.
   * The caller waits on this instead of answering from a guess.
   */
  whenCaptureKnown(): Promise<void> {
    return this.known;
  }

  /**
   * The question has been answered without a status arriving.
   *
   * There being no offscreen document at all is itself the answer: nothing holds
   * an audio graph, so nothing is capturing. Separate from {@link applyStatus}
   * because no status will ever come in that case.
   */
  clearCaptureUnknown(): void {
    this.captureUnknown = false;
    this.startUnknown = false;
    this.resolveKnown();
  }

  publish(state: OverlayState, once: Pick<OverlayState, 'expand'> = {}): void {
    this.trackStart(state.capturing);
    this.state = {
      ...state,
      capturingSince: this.startedAt,
      shortcut: this.shortcut,
      settings: this.settings,
      signedIn: this.signedIn,
      patched: this.deps.patchedFor(this.target),
    };
    delete this.state.languageMismatch;
    delete this.state.microphone;
    Object.assign(this.state, this.decorations());
    // Before the early return: a state change renames the menu item even when
    // there is no tab to push a render to.
    this.deps.refreshMenuTitle();
    if (this.target === null) return;
    // A claim we are not entitled to make yet — see `markCaptureUnknown`. The
    // state is still stored, so the moment the truth arrives the next push is
    // built on top of it.
    if (this.captureUnknown && !this.state.capturing) return;
    this.deps.render(this.target, { ...this.state, ...once });
  }

  /**
   * Stamp the start on the rising edge of `capturing`, keep it while capture
   * runs, drop it when capture stops. A rising edge after a worker restart is
   * not a start — see `startUnknown` — and leaves the start unknown.
   */
  private trackStart(capturing: boolean): void {
    if (!capturing) {
      this.startedAt = undefined;
      // Not while the question is still open: a settings write in that window
      // publishes the held `capturing: false`, which says nothing about whether
      // the capture the worker is asking about began before it.
      if (!this.captureUnknown) this.startUnknown = false;
      return;
    }
    if (this.state.capturing || this.startUnknown) return;
    if (this.carriedStart) {
      this.startedAt = this.carriedStart.since;
      this.carriedStart = null;
      return;
    }
    this.startedAt = (this.deps.now ?? Date.now)();
  }

  /**
   * Keep the running capture's start for the capture that reopens it.
   *
   * The worker reopens a capture to hand it new settings, which is a stop and a
   * start to this class. Without this the indicator would restart its timer on
   * every settings change mid-call, understating how long the meeting has been
   * recorded. The carry survives the stop and the `reset` of that reopen only;
   * any other start resets it (see `reset`). A no-op when nothing is capturing.
   */
  keepStartAcrossReopen(): void {
    if (this.state.capturing) this.carriedStart = { since: this.startedAt };
  }

  /** Reset to nothing captured, keeping the transcript on screen. */
  publishStopped(): void {
    this.publish({ capturing: false, lines: this.state.lines, outbound: 'off', errors: {} });
  }

  /** Report a capture failure, keeping the transcript on screen. */
  publishCaptureError(message: string): void {
    this.publish({
      capturing: false,
      lines: this.state.lines,
      outbound: 'off',
      errors: { capture: message },
    });
  }

  /** Merge an error into one of the worker's own slots, keeping the rest. */
  publishError(
    slot: WorkerErrorSlot,
    message: string,
    once: Pick<OverlayState, 'expand'> = {},
  ): void {
    this.publish({ ...this.state, errors: { ...this.state.errors, [slot]: message } }, once);
  }

  /**
   * Empty one of the worker's own slots, keeping the rest.
   *
   * A no-op when the slot is already empty. Recovery is detected on paths that
   * run once per audio frame, and an unconditional clear would push a render
   * for every one of them.
   */
  clearError(slot: WorkerErrorSlot): void {
    if (this.state.errors[slot] === undefined) return;
    const errors = { ...this.state.errors };
    delete errors[slot];
    this.publish({ ...this.state, errors });
  }

  /**
   * Everything the previous meeting left behind, gone before this one renders.
   *
   * A reopen keeps the start `keepStartAcrossReopen` carried; every other start
   * drops it, so a reopen that was refused cannot lend its start to a capture
   * begun later.
   */
  reset({ reopening = false }: { reopening?: boolean } = {}): void {
    this.state = { capturing: false, lines: [], outbound: 'off', errors: {} };
    this.startedAt = undefined;
    if (!reopening) {
      this.carriedStart = null;
      this.mismatch = undefined;
      this.dismissedMismatch.clear();
    }
  }

  /** A blank slate for a tab that is being handed off. */
  static blank(): OverlayState {
    return { capturing: false, lines: [], outbound: 'off', errors: {} };
  }

  applyStatus(status: CaptureStatus): void {
    // The offscreen document is the only thing that knows, and this is it
    // answering. Whatever it says, the guess is over.
    // A capture it reports running while the question was open began before this
    // worker did, so its start stays unknown.
    const resumed = this.captureUnknown && status.capturing;
    this.clearCaptureUnknown();
    if (resumed) this.startUnknown = true;
    this.publish({
      capturing: status.capturing,
      lines: this.state.lines,
      outbound: status.outbound,
      // The offscreen document owns both leg errors and reports them
      // together, so they replace their own slots wholesale — that is how it
      // clears one on recovery. `capture` and `relay` are the worker's and
      // survive — except that a relay failure is about a running capture, so
      // a status saying nothing is capturing takes it down with the capture.
      errors: {
        capture: this.state.errors.capture,
        relay: status.capturing ? this.state.errors.relay : undefined,
        ...status.errors,
      },
    });
  }

  applyTranscript(lines: TranscriptLine[]): void {
    this.publish({
      capturing: this.state.capturing,
      outbound: this.state.outbound,
      errors: this.state.errors,
      lines: lines.slice(-MAX_OVERLAY_LINES),
    });
  }
}
