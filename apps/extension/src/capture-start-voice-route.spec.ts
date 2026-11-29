import { DEFAULT_MIC_PROCESSING } from '@chatofy/types';
import { describe, expect, it } from 'vitest';
import { runCaptureStart } from './capture-start-sequence';
import { harness } from './fake-meeting-audio';
import { MeetingCapture } from './meeting-capture';
import type { CaptureSettings } from './messages';
import { withVoicePatch } from './preferences-mapping';
import { createWorkerVoiceChange, type OffscreenVoiceMessage } from './worker-voice-change';

/**
 * A voice change made while a capture is starting, along the route a real one
 * takes: the worker's voice handler, the worker's start sequence, and the
 * offscreen capture behind a message router wired the way
 * `entrypoints/offscreen/main.ts` and `entrypoints/background.ts` wire them.
 *
 * The start reports itself running only once its token, hints and tab are
 * open, and `begin` carries settings read before the hand-over. Speak switched
 * off in that window used to stay on: the capture synthesized — and the server
 * charged — every turn until the next change.
 */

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

function worker() {
  const h = harness();
  const capture = new MeetingCapture(h.deps);
  // The cache the worker records voice changes into and every start reads.
  let stored: CaptureSettings = initial;
  const loadSettings = () => Promise.resolve(structuredClone(stored));
  let started: Promise<void> = Promise.resolve();
  // What `background.ts` keeps: true from the moment `begin` is sent.
  let beginSent = false;
  const capturing = () => h.statuses.at(-1)?.capturing === true;

  // The offscreen document's handlers, called as its listener would be.
  const toOffscreen = (message: OffscreenVoiceMessage) =>
    capture.setVoice(message.voice, message.outboundVoice);

  const voiceChange = createWorkerVoiceChange({
    loadSettings,
    record: (change) => {
      if (change.voice === undefined) return Promise.resolve(false);
      stored = { ...stored, voice: withVoicePatch(stored.voice, change.voice) };
      return Promise.resolve(true);
    },
    sendPending: () => Promise.resolve(),
    afterRecorded: () => Promise.resolve(),
    isCapturing: () => capturing() || beginSent,
    sendToOffscreen: toOffscreen,
  });

  const start = (hold: { recordTarget?: Promise<void> } = {}) =>
    runCaptureStart(1, {
      ensureOffscreen: () => Promise.resolve(),
      mintStreamId: () => Promise.resolve('stream-1'),
      loadSettings,
      handOver: () => {
        beginSent = false;
      },
      recordTarget: () => hold.recordTarget ?? Promise.resolve(),
      refreshPatched: () => Promise.resolve(),
      begin: (streamId, _tabId, settings) => {
        beginSent = true;
        // Offscreen answers `begin` at once and runs the start behind it.
        started = capture.begin(streamId, settings);
        return Promise.resolve();
      },
      resendVoice: voiceChange.sendCurrent,
      stop: () => capture.stop(),
    });

  return { h, voiceChange, start, started: () => started };
}

describe('a voice change while a capture is starting', () => {
  it('reaches the capture when it was recorded after the start read its settings', async () => {
    const { h, voiceChange, start, started } = worker();
    const target = deferred();
    // A real start spends its 1–2 s here; held, so the change cannot reach a
    // leg that is already running and pass by reconfiguring it instead.
    const hints = deferred();
    h.deps.loadContextHints = () => hints.promise.then(() => undefined);

    const starting = start({ recordTarget: target.promise });
    await new Promise((resolve) => setTimeout(resolve, 0));
    await voiceChange.handle({ patch: { speak: false }, persist: true });
    target.release();
    await starting;
    hints.release();
    await started();

    expect(h.sessions.inbound!.startOptions).toMatchObject({ voiceOutput: false });
  });

  it('reaches the capture when it arrives after begin but before the capture reports running', async () => {
    const { h, voiceChange, start, started } = worker();
    const hints = deferred();
    h.deps.loadContextHints = () => hints.promise.then(() => undefined);

    await start();
    expect(h.statuses.at(-1)?.capturing).not.toBe(true);
    await voiceChange.handle({ patch: { speak: false }, persist: true });
    hints.release();
    await started();

    expect(h.statuses.at(-1)?.capturing).toBe(true);
    expect(h.sessions.inbound!.startOptions).toMatchObject({ voiceOutput: false });
  });
});
