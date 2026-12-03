import type { SessionLanguagePair } from '@chatofy/types';
import { changeCallPair, type CallPairChangeDeps } from './call-language-pair';
import { createCaptureStartWindow, type CaptureStartWindow } from './capture-start-window';
import type { CaptureSettings } from './messages';

/**
 * The worker routes a starting capture changes: the panel's `callPair` and
 * offscreen's `capture.started`, over one {@link CaptureStartWindow}.
 *
 * Lives outside `entrypoints/background.ts`, which the unit suite does not
 * cover, so the rules can be tested along the route a real change takes.
 *
 * Every pick is logged per tab with a running mark. A start takes the mark
 * when it is asked for — before it reads the room's pair — and its answer
 * applies the newest pick logged on its tab after that mark. So a pick that
 * lands anywhere in a start, or in a reopen between its stop and its start,
 * reaches the capture rather than being lost to the start's earlier read.
 */

export interface WorkerCaptureStartRoutesDeps extends Pick<
  CallPairChangeDeps,
  'remember' | 'recordAccountPair'
> {
  /** The settings stored now, for the call's pair. */
  loadSettings: (pair: SessionLanguagePair) => Promise<CaptureSettings>;
  /** Reopen the running capture on `tabId` on this pair: stop, then start it again. */
  reopen: (tabId: number, pair: SessionLanguagePair) => Promise<void>;
  /** The tab a RUNNING capture is on, or null. */
  runningTabId: () => number | null;
  /** Drop the panel's language-mismatch hint: it was about the pair being left. */
  clearMismatch: () => void;
}

export interface WorkerCaptureStartRoutes {
  startWindow: CaptureStartWindow;
  /** The pick mark a start takes when it is asked for, before anything it reads. */
  markStart: () => number;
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
  let mark = 0;
  /** The newest pick per tab. One entry per tab that was ever picked on. */
  const picks = new Map<number, { mark: number; pair: SessionLanguagePair }>();

  const reopen = async (tabId: number, pair: SessionLanguagePair): Promise<void> => {
    deps.clearMismatch();
    await deps.reopen(tabId, pair);
  };
  const startWindow = createCaptureStartWindow({
    loadSettings: deps.loadSettings,
    reopen,
    pickedSince: (tabId, since) => {
      const pick = picks.get(tabId);
      return pick && pick.mark > since ? pick.pair : undefined;
    },
  });

  return {
    startWindow,
    markStart: () => mark,
    callPair: (tab, raw) =>
      changeCallPair(tab, raw, {
        remember: (url, pair) => {
          // Logged first, whatever the memory write does: a start in progress
          // on this tab applies it when it answers.
          if (tab.id !== undefined) picks.set(tab.id, { mark: ++mark, pair });
          return deps.remember(url, pair);
        },
        recordAccountPair: deps.recordAccountPair,
        // Only a running capture is reopened here. One still starting has not
        // read its pick yet or already has; its answer applies the newest.
        capturedTabId: deps.runningTabId,
        reopen,
      }),
    started: async ({ startId, ok }) => {
      if (typeof startId !== 'number' || typeof ok !== 'boolean') return;
      await startWindow.started(startId, ok);
    },
  };
}
