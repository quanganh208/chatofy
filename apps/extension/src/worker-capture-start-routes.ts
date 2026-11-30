import type { SessionLanguagePair } from '@chatofy/types';
import { changeCallPair, type CallPairChangeDeps } from './call-language-pair';
import { createCaptureStartWindow, type CaptureStartWindow } from './capture-start-window';
import type { CaptureSettings } from './messages';

/**
 * The worker routes a starting capture changes: the panel's `callPair` and
 * offscreen's `capture.started`, over one {@link CaptureStartWindow}.
 *
 * Lives outside `entrypoints/background.ts`, which the unit suite does not
 * cover, so the rules can be tested along the route a real change takes: a
 * pair picked for a tab still starting is held rather than lost to the start's
 * earlier read, and the start's answer is what applies it.
 */

export interface WorkerCaptureStartRoutesDeps extends Pick<
  CallPairChangeDeps,
  'remember' | 'recordAccountPair'
> {
  /** The settings stored now, for the call's pair. */
  loadSettings: (pair: SessionLanguagePair) => Promise<CaptureSettings>;
  /** Reopen the running capture on `tabId` on this pair: stop, then start it again. */
  reopen: (tabId: number, pair: SessionLanguagePair) => Promise<void>;
  /** The tab a RUNNING capture is on, or null; a starting one is the window's. */
  runningTabId: () => number | null;
  /** Drop the panel's language-mismatch hint: it was about the pair being left. */
  clearMismatch: () => void;
}

export interface WorkerCaptureStartRoutes {
  startWindow: CaptureStartWindow;
  /** A pair chosen for the call in `tab`, from its overlay. */
  callPair: (
    tab: { id?: number; url?: string },
    raw: unknown,
  ) => Promise<SessionLanguagePair | undefined>;
  /** Offscreen's answer to a `begin`, as it arrives: unchecked. */
  started: (message: { startId?: unknown; ok?: unknown }) => Promise<void>;
}

export function createWorkerCaptureStartRoutes(
  deps: WorkerCaptureStartRoutesDeps,
): WorkerCaptureStartRoutes {
  const reopen = async (tabId: number, pair: SessionLanguagePair): Promise<void> => {
    deps.clearMismatch();
    await deps.reopen(tabId, pair);
  };
  const startWindow = createCaptureStartWindow({ loadSettings: deps.loadSettings, reopen });

  return {
    startWindow,
    callPair: (tab, raw) =>
      changeCallPair(tab, raw, {
        remember: deps.remember,
        recordAccountPair: deps.recordAccountPair,
        // A tab still starting counts as captured: its pair is held below and
        // applied once the start answers.
        capturedTabId: () => startWindow.startingTabId ?? deps.runningTabId(),
        reopen: async (tabId, pair) => {
          if (startWindow.holdPair(tabId, pair)) return;
          await reopen(tabId, pair);
        },
      }),
    started: async ({ startId, ok }) => {
      if (typeof startId !== 'number' || typeof ok !== 'boolean') return;
      await startWindow.started(startId, ok);
    },
  };
}
