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
  return { reopen, loadSettings, startWindow: createCaptureStartWindow({ loadSettings, reopen }) };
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
  it('holds a pair only for the tab that is starting', () => {
    const { startWindow } = setup();
    expect(startWindow.holdPair(1, SETTINGS.languagePair)).toBe(false);
    startWindow.handOver(1);
    expect(startWindow.startingTabId).toBe(1);
    expect(startWindow.holdPair(2, SETTINGS.languagePair)).toBe(false);
    expect(startWindow.holdPair(1, SETTINGS.languagePair)).toBe(true);
  });

  it('acts on the first running report only', async () => {
    const { startWindow, reopen } = setup({ outbound: true });
    startWindow.handOver(1);
    startWindow.begun(SETTINGS);
    await startWindow.reported(false);
    expect(reopen).not.toHaveBeenCalled();
    await startWindow.reported(true);
    await startWindow.reported(true);
    expect(reopen).toHaveBeenCalledTimes(1);
    expect(reopen).toHaveBeenCalledWith(1, SETTINGS.languagePair);
    expect(startWindow.startingTabId).toBeNull();
    // A voice still reaches the running capture.
    expect(startWindow.beginSent).toBe(true);
  });

  it('does nothing for a report that arrives before begin', async () => {
    const { startWindow, loadSettings } = setup({ outbound: true });
    startWindow.handOver(1);
    await startWindow.reported(true);
    expect(loadSettings).not.toHaveBeenCalled();
    expect(startWindow.beginSent).toBe(false);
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
    startWindow.handOver(1);
    startWindow.begun(SETTINGS);
    const catchUp = startWindow.reported(true);
    startWindow.close();
    release();
    await catchUp;
    expect(reopen).not.toHaveBeenCalled();
    expect(startWindow.beginSent).toBe(false);
  });
});
