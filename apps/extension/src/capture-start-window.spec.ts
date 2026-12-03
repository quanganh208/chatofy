import { DEFAULT_MIC_PROCESSING } from '@chatofy/types';
import { describe, expect, it, vi } from 'vitest';
import { createCaptureStartWindow, reopenFieldsDiffer } from './capture-start-window';
import type { CaptureSettings } from './messages';

const SETTINGS: CaptureSettings = {
  languagePair: { source: 'en', target: 'vi' },
  voice: { speak: true, gender: 'female', speed: 1, volume: 1 },
  outboundVoice: { gender: 'male', speed: 1 },
  apiBaseUrl: 'http://api.test',
  reportMetrics: false,
  outbound: false,
  micProcessing: DEFAULT_MIC_PROCESSING,
};

function setup(stored: Partial<CaptureSettings> = {}) {
  const reopen = vi.fn(() => Promise.resolve());
  const loadSettings = vi.fn((pair: CaptureSettings['languagePair']) =>
    Promise.resolve({ ...SETTINGS, ...stored, languagePair: pair }),
  );
  // One pick on tab 1, at mark 5.
  const pickedSince = vi.fn((tabId: number, since: number) =>
    tabId === 1 && since < 5 ? ({ source: 'en', target: 'zh' } as const) : undefined,
  );
  const startWindow = createCaptureStartWindow({ loadSettings, reopen, pickedSince });
  return { reopen, loadSettings, pickedSince, startWindow };
}

describe('reopenFieldsDiffer', () => {
  it('ignores the fields a capture takes in place', () => {
    const voiceOnly = { ...SETTINGS, voice: { ...SETTINGS.voice, speak: false } };
    expect(reopenFieldsDiffer(SETTINGS, voiceOnly)).toBe(false);
  });

  it.each([
    ['the pair', { languagePair: { source: 'detect', target: 'vi' } }],
    ['the outbound switch', { outbound: true }],
    ['mic processing', { micProcessing: { ...DEFAULT_MIC_PROCESSING, autoGainControl: false } }],
  ] as const)('sees %s', (_name, change) => {
    expect(reopenFieldsDiffer(SETTINGS, { ...SETTINGS, ...change })).toBe(true);
  });
});

describe('createCaptureStartWindow', () => {
  it('applies a pick made on the tab after the start was asked for', async () => {
    const { startWindow, reopen } = setup();
    startWindow.handOver(1, 4);
    expect(startWindow.startingTabId).toBe(1);
    await startWindow.started(startWindow.begun(SETTINGS), true);
    expect(reopen).toHaveBeenCalledWith(1, { source: 'en', target: 'zh' });
  });

  it('ignores a pick made before the start was asked for', async () => {
    const { startWindow, reopen } = setup();
    startWindow.handOver(1, 5);
    await startWindow.started(startWindow.begun(SETTINGS), true);
    expect(reopen).not.toHaveBeenCalled();
  });

  it("acts on this start's answer only, once", async () => {
    const { startWindow, reopen } = setup({ outbound: true });
    startWindow.handOver(1, 5);
    const startId = startWindow.begun(SETTINGS);
    await startWindow.started(startId - 1, true);
    expect(reopen).not.toHaveBeenCalled();
    await startWindow.started(startId, true);
    await startWindow.started(startId, true);
    expect(reopen).toHaveBeenCalledTimes(1);
    expect(reopen).toHaveBeenCalledWith(1, SETTINGS.languagePair);
    expect(startWindow.startingTabId).toBeNull();
    // A voice still reaches the running capture.
    expect(startWindow.beginSent).toBe(true);
  });

  it('ends with nothing to apply when the start failed, keeping voices flowing', async () => {
    const { startWindow, loadSettings, reopen } = setup({ outbound: true });
    startWindow.handOver(1, 5);
    const startId = startWindow.begun(SETTINGS);
    await startWindow.started(startId, false);
    expect(startWindow.startingTabId).toBeNull();
    expect(loadSettings).not.toHaveBeenCalled();
    expect(reopen).not.toHaveBeenCalled();
    expect(startWindow.beginSent).toBe(true);
  });

  it('names each start apart', () => {
    const { startWindow } = setup();
    startWindow.handOver(1, 5);
    const first = startWindow.begun(SETTINGS);
    startWindow.handOver(1, 5);
    expect(startWindow.begun(SETTINGS)).not.toBe(first);
  });

  it('drops the catch-up when a stop lands while the stored settings are read', async () => {
    const { startWindow, reopen, loadSettings } = setup({ outbound: true });
    let release!: () => void;
    loadSettings.mockImplementationOnce(
      (pair) =>
        new Promise((resolve) => {
          release = () => resolve({ ...SETTINGS, outbound: true, languagePair: pair });
        }),
    );
    startWindow.handOver(1, 5);
    const catchUp = startWindow.started(startWindow.begun(SETTINGS), true);
    startWindow.close();
    release();
    await catchUp;
    expect(reopen).not.toHaveBeenCalled();
    expect(startWindow.beginSent).toBe(false);
  });
});
