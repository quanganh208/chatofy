import { DEFAULT_MIC_PROCESSING, type SessionLanguagePair } from '@chatofy/types';
import { describe, expect, it, vi } from 'vitest';
import { runCaptureStart } from './capture-start-sequence';
import { harness } from './fake-meeting-audio';
import { MeetingCapture } from './meeting-capture';
import type { CaptureSettings } from './messages';
import { beginCapture } from './offscreen-begin';
import { createWorkerCaptureStartRoutes } from './worker-capture-start-routes';

/**
 * A pair or capture-settings change made while a capture is starting, along the
 * route a real one takes: the panel's `callPair` route and the stored machine
 * settings, the worker's start sequence and start window, and the offscreen
 * capture reporting its status back, wired the way `entrypoints/background.ts`
 * and `entrypoints/offscreen/main.ts` wire them.
 *
 * The start reports itself running only once its token, hints and tab are
 * open, and `begin` carries settings read before then. A change in that window
 * used to be saved and never applied: the call ran on the old pair while the
 * popup showed the new one.
 */

const TAB = 1;

const initial: CaptureSettings = {
  languagePair: { source: 'en', target: 'vi' },
  voice: { speak: true, gender: 'female', speed: 1, volume: 1 },
  outboundVoice: { gender: 'male', speed: 1 },
  apiBaseUrl: 'http://api.test',
  reportMetrics: false,
  outbound: false,
  micProcessing: DEFAULT_MIC_PROCESSING,
};

function deferred(): { promise: Promise<void>; release: () => void } {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => (release = resolve));
  return { promise, release };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

const ROOM_URL = 'https://meet.google.com/abc-defg-hij';

function worker() {
  const h = harness();
  const capture = new MeetingCapture(h.deps);
  // This machine's settings, which a `settings` message saves and every start reads.
  let stored: CaptureSettings = initial;
  // The room's remembered pair, which a `callPair` message writes.
  let roomPair: SessionLanguagePair | undefined;
  const loadSettings = (pair?: SessionLanguagePair) =>
    Promise.resolve(structuredClone({ ...stored, ...(pair ? { languagePair: pair } : {}) }));

  let started: Promise<void> = Promise.resolve();
  let catchUp: Promise<void> = Promise.resolve();
  let activeTabId: number | null = null;
  const begins: CaptureSettings[] = [];
  const toFailures: unknown[] = [];

  // The worker's routes, wired the way `entrypoints/background.ts` wires them.
  const routes = createWorkerCaptureStartRoutes({
    loadSettings,
    reopen: async (tabId, pair) => {
      const pickMark = routes.markStart();
      await stop();
      await start(tabId, pair, {}, pickMark);
    },
    remember: (_url, picked) => {
      roomPair = picked;
      return Promise.resolve(true);
    },
    recordAccountPair: () => Promise.resolve(),
    runningTabId: () => (h.statuses.at(-1)?.capturing === true ? activeTabId : null),
    clearMismatch: () => {},
  });
  const { startWindow } = routes;

  const stop = async () => {
    startWindow.close();
    await capture.stop();
  };

  const start = (
    tabId: number,
    pair: SessionLanguagePair | undefined,
    hold: { ensureOffscreen?: Promise<void>; recordTarget?: Promise<void> } = {},
    pickMark = routes.markStart(),
  ) => {
    // As `startCapture` does: the mark first, then the room's pair, read
    // before anything `runCaptureStart` waits on.
    const startPair = pair ?? roomPair;
    return runCaptureStart(tabId, {
      ensureOffscreen: () => hold.ensureOffscreen ?? Promise.resolve(),
      mintStreamId: () => Promise.resolve('stream-1'),
      loadSettings: () => loadSettings(startPair),
      handOver: (target) => startWindow.handOver(target, pickMark),
      recordTarget: (target) => {
        activeTabId = target;
        return hold.recordTarget ?? Promise.resolve();
      },
      refreshPatched: () => Promise.resolve(),
      begin: (streamId, _tabId, settings) => {
        const startId = startWindow.begun(settings);
        begins.push(settings);
        // Offscreen answers `begin` at once and runs the start behind it; its
        // `capture.started` goes to the worker's route.
        started = beginCapture(capture, { streamId, settings, patched: false, startId }, (m) => {
          catchUp = routes.started(m).catch((error: unknown) => {
            toFailures.push(error);
          });
        });
        return Promise.resolve();
      },
      resendVoice: () => Promise.resolve(),
      stop,
    });
  };

  /** The panel's pair pick on `tabId`, through the worker's `callPair` route. */
  const pickPair = (pair: SessionLanguagePair, tabId = TAB) =>
    routes.callPair({ id: tabId, url: ROOM_URL }, pair);

  /** A `settings` message: saved, and not applied, because nothing is running yet. */
  const saveSettings = (change: Partial<CaptureSettings>) => {
    stored = { ...stored, ...change };
  };

  /** Until every start and catch-up the answers set off has finished. */
  const settle = async () => {
    for (let i = 0; i < 5; i += 1) {
      await started;
      await catchUp;
      await tick();
    }
  };

  return {
    h,
    capture,
    startWindow,
    start,
    stop,
    pickPair,
    saveSettings,
    settle,
    begins,
    toFailures,
  };
}

describe('a pair or capture setting changed while a capture is starting', () => {
  it('reopens on a pair picked after begin but before the capture reports running', async () => {
    const w = worker();
    const hints = deferred();
    w.h.deps.loadContextHints = () => hints.promise.then(() => undefined);

    await w.start(TAB, undefined);
    expect(w.h.statuses.at(-1)?.capturing).not.toBe(true);
    await w.pickPair({ source: 'en', target: 'zh' });
    // Held, not applied: nothing is running yet to reopen.
    expect(w.begins).toHaveLength(1);

    hints.release();
    await w.settle();

    expect(w.toFailures).toEqual([]);
    expect(w.begins.map((b) => b.languagePair)).toEqual([
      { source: 'en', target: 'vi' },
      { source: 'en', target: 'zh' },
    ]);
    expect(w.h.statuses.at(-1)?.capturing).toBe(true);
    expect(w.h.sessions.inbound!.startOptions?.languagePair).toEqual({
      source: 'en',
      target: 'zh',
    });
  });

  it('reopens on a pair picked after the start read its settings but before begin', async () => {
    const w = worker();
    const target = deferred();

    const starting = w.start(TAB, undefined, { recordTarget: target.promise });
    await tick();
    await w.pickPair({ source: 'en', target: 'zh' });
    target.release();
    await starting;
    await w.settle();

    expect(w.begins.at(-1)?.languagePair).toEqual({ source: 'en', target: 'zh' });
    expect(w.h.sessions.inbound!.startOptions?.languagePair).toEqual({
      source: 'en',
      target: 'zh',
    });
  });

  it('reopens on mic processing changed in the window', async () => {
    const w = worker();
    const hints = deferred();
    w.h.deps.loadContextHints = () => hints.promise.then(() => undefined);
    const changed = { ...DEFAULT_MIC_PROCESSING, echoCancellation: false };

    await w.start(TAB, undefined);
    w.saveSettings({ micProcessing: changed });
    hints.release();
    await w.settle();

    expect(w.begins).toHaveLength(2);
    expect(w.begins.at(-1)?.micProcessing).toEqual(changed);
    expect(w.h.statuses.at(-1)?.capturing).toBe(true);
  });

  it('does not reopen when what was saved in the window matches what the capture started with', async () => {
    const w = worker();
    const hints = deferred();
    w.h.deps.loadContextHints = () => hints.promise.then(() => undefined);

    await w.start(TAB, undefined);
    // The same values written again, and the pair the call already runs on.
    w.saveSettings({ outbound: false, micProcessing: { ...DEFAULT_MIC_PROCESSING } });
    await w.pickPair({ source: 'en', target: 'vi' });
    hints.release();
    await w.settle();

    expect(w.begins).toHaveLength(1);
    expect(w.h.statuses.at(-1)?.capturing).toBe(true);
  });

  it('does not reopen a capture that was stopped before it reported running', async () => {
    const w = worker();
    const hints = deferred();
    w.h.deps.loadContextHints = () => hints.promise.then(() => undefined);

    await w.start(TAB, undefined);
    await w.pickPair({ source: 'en', target: 'zh' });
    // The window closes with the stop, and the pair it held goes with it.
    await w.stop();
    hints.release();
    await w.settle();

    expect(w.begins).toHaveLength(1);
    expect(w.h.statuses.at(-1)?.capturing).not.toBe(true);
  });

  it('is not ended early by a status from the capture the start replaces', async () => {
    const w = worker();
    await w.start(2, undefined);
    await w.settle();
    expect(w.h.statuses.at(-1)?.capturing).toBe(true);

    // Moving to TAB: the capture on tab 2 stays live through this start's wait.
    const hints = deferred();
    w.h.deps.loadContextHints = () => hints.promise.then(() => undefined);
    await w.start(TAB, undefined);
    // Its microphone toggled: a `capturing: true` status that says nothing about TAB.
    w.capture.setTransmitting(true);
    w.capture.setTransmitting(false);
    expect(w.h.statuses.at(-1)?.capturing).toBe(true);
    expect(w.startWindow.startingTabId).toBe(TAB);

    await w.pickPair({ source: 'en', target: 'zh' });
    hints.release();
    await w.settle();

    expect(w.toFailures).toEqual([]);
    expect(w.begins.at(-1)?.languagePair).toEqual({ source: 'en', target: 'zh' });
    expect(w.h.sessions.inbound!.startOptions?.languagePair).toEqual({
      source: 'en',
      target: 'zh',
    });
  });

  it('ends the window when the start fails', async () => {
    const w = worker();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    w.h.deps.loadAccessToken = () => Promise.resolve(null);

    await w.start(TAB, undefined);
    await w.settle();

    expect(w.startWindow.startingTabId).toBeNull();
    // A pick on the tab now changes the room, and reopens nothing.
    await w.pickPair({ source: 'en', target: 'zh' });
    expect(w.begins).toHaveLength(1);
  });

  it('reopens on a pair picked before the start read its settings, while offscreen opened', async () => {
    const w = worker();
    const offscreen = deferred();

    const starting = w.start(TAB, undefined, { ensureOffscreen: offscreen.promise });
    await tick();
    // Before the hand-over: nothing is starting on the tab yet, as far as any
    // window can tell, and the start has already read the room's pair.
    expect(w.startWindow.startingTabId).toBeNull();
    await w.pickPair({ source: 'en', target: 'zh' });
    offscreen.release();
    await starting;
    await w.settle();

    expect(w.toFailures).toEqual([]);
    expect(w.begins.map((b) => b.languagePair)).toEqual([
      { source: 'en', target: 'vi' },
      { source: 'en', target: 'zh' },
    ]);
    expect(w.h.sessions.inbound!.startOptions?.languagePair).toEqual({
      source: 'en',
      target: 'zh',
    });
  });

  it('does not reopen for a pick made before the start was asked for', async () => {
    const w = worker();
    await w.pickPair({ source: 'en', target: 'zh' });
    await w.start(TAB, undefined);
    await w.settle();

    // Read as the room's pair, and started on it once.
    expect(w.begins.map((b) => b.languagePair)).toEqual([{ source: 'en', target: 'zh' }]);
  });
});
