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
    resendVoice: vi.fn(step('resendVoice', Promise.resolve())),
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

  it.each(['recordTarget', 'refreshPatched', 'begin'] as const)(
    'stops the running capture once when %s fails after the hand-over',
    async (failing) => {
      const { all } = steps({ [failing]: () => Promise.reject(new Error(failing)) });
      await expect(runCaptureStart(2, all)).rejects.toThrow(failing);
      expect(all.handOver).toHaveBeenCalledTimes(1);
      expect(all.stop).toHaveBeenCalledTimes(1);
    },
  );

  it('keeps the original error when the rollback stop also fails', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { all } = steps({
      begin: () => Promise.reject(new Error('begin')),
      stop: () => Promise.reject(new Error('stop')),
    });
    await expect(runCaptureStart(2, all)).rejects.toThrow('begin');
  });

  it('keeps a started capture when the current voice cannot be handed over', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { all } = steps({ resendVoice: () => Promise.reject(new Error('storage')) });
    await expect(runCaptureStart(2, all)).resolves.toBeUndefined();
    expect(all.stop).not.toHaveBeenCalled();
  });

  it('does not ask about the microphone patch when the outbound leg is off', async () => {
    const { all } = steps({
      loadSettings: () => Promise.resolve({ outbound: false } as CaptureSettings),
    });
    await runCaptureStart(2, all);
    expect(all.refreshPatched).not.toHaveBeenCalled();
    expect(all.begin).toHaveBeenCalled();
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
      'resendVoice',
    ]);
    expect(all.begin).toHaveBeenCalledWith('stream', 2, SETTINGS);
    expect(all.stop).not.toHaveBeenCalled();
  });
});
