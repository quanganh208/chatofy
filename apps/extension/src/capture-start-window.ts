import type { SessionLanguagePair } from '@chatofy/types';
import type { CaptureSettings } from './messages';

/**
 * The worker's view of a capture that is starting: from the moment a start is
 * asked for until offscreen answers its `begin` with `capture.started`, which
 * takes 1–2 s (token, context hints, tab). Not until a `status` says
 * `capturing: true`: any live capture sends that whenever its mic is muted or a
 * leg fails — the capture a start replaces included — so it cannot say THIS
 * start finished. `publisher.capturing` is false the whole time, so a change
 * made in it would otherwise be saved and never reach the capture it was for.
 *
 * Two kinds of change cross it, and both go through here:
 *
 * - A voice is applied in place: offscreen keeps one sent after `begin` for the
 *   legs it has not built yet, so the worker sends it as soon as {@link beginSent}
 *   is true (`worker-voice-change.ts`).
 * - The pair, the outbound switch and mic processing are applied by reopening,
 *   which cannot happen until there is a running capture to reopen. So once
 *   offscreen answers that this start is running, the settings stored NOW are
 *   compared with the snapshot `begin` carried, and the capture is reopened on
 *   them only when one of those fields differs — an unchanged setting costs no
 *   reopen.
 *
 * The call's pair is not a stored setting: it is the room's, chosen for this
 * call (`call-language-pair.ts`), and a start carries the one it read early on.
 * So the comparison reads the stored settings for the pair last picked on the
 * tab SINCE the start was asked for, when there is one: a pick that landed
 * before the hand-over, while the start was still minting its stream or
 * reading its settings, counts as much as one after it.
 */

export interface CaptureStartWindowDeps {
  /** The settings stored now, for the call's pair. */
  loadSettings: (pair: SessionLanguagePair) => Promise<CaptureSettings>;
  /** Reopen the capture on `tabId` on this pair: stop, then start it again. */
  reopen: (tabId: number, pair: SessionLanguagePair) => Promise<void>;
  /** The pair last picked on `tabId` after the mark `since`, or undefined. */
  pickedSince: (tabId: number, since: number) => SessionLanguagePair | undefined;
}

export interface CaptureStartWindow {
  /**
   * A start is taking `tabId`. `since` is the pick mark taken when the start
   * was asked for. Forgets whatever an earlier start left.
   */
  handOver: (tabId: number, since: number) => void;
  /**
   * `begin` is being sent with `settings`: from here a voice reaches the
   * capture. Answers the id `begin` carries and `capture.started` echoes.
   */
  begun: (settings: CaptureSettings) => number;
  /**
   * True once `begin` was sent, until a stop or the next hand-over. Left set
   * after a start that failed: offscreen then only records a voice, which its
   * next `begin` replaces.
   */
  readonly beginSent: boolean;
  /** The tab a start is taking and has not yet been answered for, or null. */
  readonly startingTabId: number | null;
  /** The capture stopped: nothing is starting any more. */
  close: () => void;
  /**
   * Offscreen answered the start `startId`. A running answer to the current
   * start ends the window and reopens the capture when the stored settings
   * moved since the snapshot; a failed one ends it with nothing to apply. An
   * answer to any other start is ignored.
   */
  started: (startId: number, ok: boolean) => Promise<void>;
}

/** Whether `a` and `b` differ in a field a running capture only takes by reopening. */
export function reopenFieldsDiffer(
  a: Pick<CaptureSettings, 'languagePair' | 'outbound' | 'micProcessing'>,
  b: Pick<CaptureSettings, 'languagePair' | 'outbound' | 'micProcessing'>,
): boolean {
  return (
    a.languagePair.source !== b.languagePair.source ||
    a.languagePair.target !== b.languagePair.target ||
    a.outbound !== b.outbound ||
    JSON.stringify(a.micProcessing) !== JSON.stringify(b.micProcessing)
  );
}

export function createCaptureStartWindow(deps: CaptureStartWindowDeps): CaptureStartWindow {
  let tabId: number | null = null;
  let since = 0;
  let snapshot: CaptureSettings | null = null;
  /** True from the hand-over until this start's answer, a stop, or the next start. */
  let awaitingReport = false;
  /**
   * Counts every `begin`, so an answer names the start it is about. Seeded from
   * the clock: a worker that restarted must not reuse an id a start from before
   * it is still answering with.
   */
  let lastStartId = Date.now();
  let startId: number | null = null;

  const close = (): void => {
    tabId = null;
    snapshot = null;
    startId = null;
    awaitingReport = false;
  };

  return {
    handOver: (target, mark) => {
      close();
      tabId = target;
      since = mark;
      awaitingReport = true;
    },
    begun: (settings) => {
      snapshot = settings;
      lastStartId += 1;
      startId = lastStartId;
      return startId;
    },
    get beginSent() {
      return snapshot !== null;
    },
    get startingTabId() {
      return awaitingReport ? tabId : null;
    },
    close,
    started: async (answered, ok) => {
      if (!awaitingReport || answered !== startId || snapshot === null || tabId === null) return;
      // Taken before the await: a stop or another start landing meanwhile owns
      // the window from then on, and this answer must not act for it.
      awaitingReport = false;
      // Failed: nothing runs to reopen. The snapshot stays, so a voice is still
      // recorded by offscreen for its next `begin` (see `beginSent`).
      if (!ok) return;
      const started = snapshot;
      const target = tabId;
      const pair = deps.pickedSince(target, since) ?? started.languagePair;
      const latest = await deps.loadSettings(pair);
      if (tabId !== target || snapshot !== started) return;
      if (reopenFieldsDiffer(started, latest)) await deps.reopen(target, latest.languagePair);
    },
  };
}
