import { describe, expect, it, vi } from 'vitest';
import { runCaptureStart, type CaptureStartSteps } from './capture-start-sequence';
import type { CaptureSettings } from './messages';

const SETTINGS = { outbound: true } as CaptureSettings;

function steps(overrides: Partial<CaptureStartSteps> = {}) {
  const calls: string[] = [];
  const step =
    <T>(name: string, value: T) =>
    () => {
      calls.push(name);
      return value;
    };
  const all: CaptureStartSteps = {
    ensureOffscreen: vi.fn(step('ensureOffscreen', Promise.resolve())),
    mintStreamId: vi.fn(step('mintStreamId', Promise.resolve('stream'))),
    loadSettings: vi.fn(step('loadSettings', Promise.resolve(SETTINGS))),
    handOver: vi.fn(step('handOver', undefined)),
    recordTarget: vi.fn(step('recordTarget', Promise.resolve())),
    refreshPatched: vi.fn(step('refreshPatched', Promise.resolve())),
    begin: vi.fn(step('begin', Promise.resolve())),
    stop: vi.fn(step('stop', Promise.resolve())),
    ...overrides,
  };
  return { all, calls };
}

describe('runCaptureStart', () => {
  it('refuses before anything changes when the stream id cannot be minted', async () => {
    const { all, calls } = steps({
      mintStreamId: () => Promise.reject(new Error('no activeTab grant')),
    });
    await expect(runCaptureStart(2, all)).rejects.toThrow('no activeTab grant');
    expect(calls).toEqual(['ensureOffscreen']);
    expect(all.handOver).not.toHaveBeenCalled();
    expect(all.stop).not.toHaveBeenCalled();
  });

  it('refuses before anything changes when the settings cannot be read', async () => {
    const { all } = steps({ loadSettings: () => Promise.reject(new Error('storage')) });
    await expect(runCaptureStart(2, all)).rejects.toThrow('storage');
    expect(all.handOver).not.toHaveBeenCalled();
  });

  it('stops the running capture when the start fails after the hand-over', async () => {
    const { all, calls } = steps({
      recordTarget: () => Promise.reject(new Error('session storage')),
    });
    await expect(runCaptureStart(2, all)).rejects.toThrow('session storage');
    expect(calls).toEqual(['ensureOffscreen', 'mintStreamId', 'loadSettings', 'handOver', 'stop']);
    expect(all.begin).not.toHaveBeenCalled();
  });

  it('runs in order and begins with the minted stream', async () => {
    const { all, calls } = steps();
    await runCaptureStart(2, all);
    expect(calls).toEqual([
      'ensureOffscreen',
      'mintStreamId',
      'loadSettings',
      'handOver',
      'recordTarget',
      'refreshPatched',
      'begin',
    ]);
    expect(all.begin).toHaveBeenCalledWith('stream', 2, SETTINGS);
    expect(all.stop).not.toHaveBeenCalled();
  });
});
