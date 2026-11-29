import { DEFAULT_MIC_PROCESSING } from '@chatofy/types';
import { describe, expect, it, vi } from 'vitest';
import type { CaptureSettings } from './messages';
import type { SyncedChange } from './preferences-mapping';
import {
  createWorkerVoiceChange,
  liveVoicesOf,
  type OffscreenVoiceMessage,
  type WorkerVoiceChangeDeps,
} from './worker-voice-change';

const settings: CaptureSettings = {
  languagePair: { source: 'en', target: 'vi' },
  voice: { speak: true, gender: 'female', speed: 1, volume: 1 },
  outboundVoice: { gender: 'male', voice: 'en-1', speed: 1 },
  apiBaseUrl: 'http://api.test',
  reportMetrics: false,
  outbound: true,
  micProcessing: DEFAULT_MIC_PROCESSING,
};

function setup(capturing = true) {
  const recorded: SyncedChange[] = [];
  const sent: OffscreenVoiceMessage[] = [];
  const deps: WorkerVoiceChangeDeps = {
    loadSettings: () => Promise.resolve(settings),
    record: (change) => {
      recorded.push(change);
      return Promise.resolve(true);
    },
    sendPending: vi.fn(() => Promise.resolve()),
    afterRecorded: vi.fn(() => Promise.resolve()),
    isCapturing: () => capturing,
    sendToOffscreen: (message) => sent.push(message),
  };
  return { deps, recorded, sent, handle: createWorkerVoiceChange(deps).handle };
}

describe('liveVoicesOf', () => {
  it('applies a change to the meeting voice when no language or the target is named', () => {
    expect(liveVoicesOf(settings, { speak: false }, undefined).voice.speak).toBe(false);
    expect(liveVoicesOf(settings, { volume: 0.3 }, 'vi').voice.volume).toBe(0.3);
  });

  it("applies a change to the user's own voice when the outbound target is named", () => {
    const live = liveVoicesOf(settings, { voice: null, speed: 1.5 }, 'en');
    expect(live.voice).toEqual(settings.voice);
    expect(live.outboundVoice).toEqual({ gender: 'male', speed: 1.5 });
  });

  it("never gives the user's own voice a volume", () => {
    expect(liveVoicesOf(settings, { volume: 0.3 }, 'en').outboundVoice).toEqual(
      settings.outboundVoice,
    );
  });

  it('changes neither leg for a language neither speaks', () => {
    expect(liveVoicesOf(settings, { volume: 0 }, 'zh')).toEqual({
      voice: settings.voice,
      outboundVoice: settings.outboundVoice,
    });
  });
});

describe('the worker voice handler', () => {
  it('hands a dragged value to the capture without keeping it', async () => {
    const { handle, recorded, sent, deps } = setup();

    await handle({ patch: { volume: 0.4 }, persist: false });

    expect(recorded).toEqual([]);
    expect(deps.sendPending).not.toHaveBeenCalled();
    expect(sent).toEqual([
      {
        to: 'offscreen',
        type: 'voice',
        voice: { ...settings.voice, volume: 0.4 },
        outboundVoice: settings.outboundVoice,
      },
    ]);
  });

  it('keeps a kept change, saves it, and shows it on the overlay', async () => {
    const { handle, recorded, deps, sent } = setup();

    await handle({ patch: { gender: 'female', speed: 2 }, persist: true, language: 'en' });

    expect(recorded).toEqual([{ voice: { gender: 'female', speed: 2 }, voiceLanguage: 'en' }]);
    expect(deps.sendPending).toHaveBeenCalledWith('http://api.test');
    expect(deps.afterRecorded).toHaveBeenCalledTimes(1);
    expect(sent[0]!.outboundVoice).toMatchObject({ gender: 'female', speed: 2 });
  });

  it('keeps a change to the meeting voice for the language the call is read in', async () => {
    const { handle, recorded, deps } = setup();
    // A room whose own pair is read in English, while the account's is not.
    deps.loadSettings = () =>
      Promise.resolve({ ...settings, languagePair: { source: 'vi', target: 'en' } });

    await handle({ patch: { speak: false }, persist: true });

    expect(recorded).toEqual([{ voice: { speak: false }, voiceLanguage: 'en' }]);
  });

  it('sends nothing to an idle worker and drops an unreadable patch', async () => {
    const idle = setup(false);
    await idle.handle({ patch: { volume: 0.5 }, persist: false });
    expect(idle.sent).toEqual([]);

    const live = setup();
    await live.handle({ patch: { speed: 9, volume: 'loud' }, persist: true });
    expect(live.recorded).toEqual([]);
    expect(live.sent).toEqual([]);
  });

  it('applies changes in the order they arrived, however long each takes', async () => {
    const { deps, sent } = setup();
    let release!: () => void;
    const slow = new Promise<void>((resolve) => (release = resolve));
    // The first change is held up in its write; the second must wait for it.
    deps.record = () => slow.then(() => true);
    const { handle } = createWorkerVoiceChange(deps);

    const first = handle({ patch: { volume: 0.2 }, persist: true });
    const second = handle({ patch: { volume: 0.9 }, persist: false });
    release();
    await Promise.all([first, second]);

    expect(sent.map((message) => message.voice.volume)).toEqual([0.2, 0.9]);
  });
});
