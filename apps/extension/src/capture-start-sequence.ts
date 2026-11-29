import type { CaptureSettings } from './messages';

/**
 * The order a capture start runs in, kept apart from the worker so it can be
 * tested: everything that can refuse runs BEFORE anything the reader can see
 * changes, and a failure after that point undoes the start rather than leaving
 * a half-moved capture behind.
 *
 * The rule it protects is the recording indicator's. A start that fails early —
 * the commonest is a second meeting tab pressed from its overlay, where
 * `tabCapture` refuses for want of an `activeTab` grant — must leave a running
 * capture and its indicator exactly as they were. A start that fails late, after
 * the old tab's overlay was blanked, must not leave the old tab recording with
 * no indicator: the running capture is stopped, so "nothing is being captured"
 * is what the worker says and what is true.
 */
export interface CaptureStartSteps {
  ensureOffscreen: () => Promise<void>;
  /** Single-use and short-lived; rejects without an `activeTab` grant. */
  mintStreamId: (tabId: number) => Promise<string>;
  loadSettings: () => Promise<CaptureSettings>;
  /** Clears the previous capture's state and blanks the tab being left. */
  handOver: (tabId: number) => void;
  /** Records the tab as the captured one, in memory and in session storage. */
  recordTarget: (tabId: number) => Promise<void>;
  refreshPatched: (tabId: number) => Promise<void>;
  begin: (streamId: string, tabId: number, settings: CaptureSettings) => Promise<void>;
  /**
   * After `begin`: hand the capture the voices stored now. `begin` carries the
   * snapshot read before the hand-over; a voice changed since must not wait for
   * the next change or restart (speak off would still be synthesized and
   * charged). A failure is logged, not undone: the capture runs on the snapshot.
   */
  resendVoice: () => Promise<void>;
  /** Ends whatever the offscreen document is capturing. */
  stop: () => Promise<void>;
}

export async function runCaptureStart(tabId: number, steps: CaptureStartSteps): Promise<void> {
  await steps.ensureOffscreen();
  const streamId = await steps.mintStreamId(tabId);
  const settings = await steps.loadSettings();

  steps.handOver(tabId);
  try {
    await steps.recordTarget(tabId);
    // Asked here rather than assumed, so the overlay's first render tells the
    // truth about whether this page can carry the user's translated voice.
    if (settings.outbound) await steps.refreshPatched(tabId);
    await steps.begin(streamId, tabId, settings);
  } catch (error) {
    await steps.stop().catch((stopError: unknown) => {
      console.warn('[chatofy] could not stop after a failed start', stopError);
    });
    throw error;
  }
  await steps.resendVoice().catch((error: unknown) => {
    console.warn('[chatofy] could not hand the starting capture its current voice', error);
  });
}
