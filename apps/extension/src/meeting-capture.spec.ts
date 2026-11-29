import { DEFAULT_MIC_PROCESSING } from '@chatofy/types';
import { describe, expect, it, vi } from 'vitest';
import { harness } from './fake-meeting-audio';
import { t } from './i18n';
import { microphoneBlockedMessage } from './microphone-permission';
import { ReaderFacingError } from './reader-facing-error';
import { MeetingCapture } from './meeting-capture';
import type { CaptureSettings } from './messages';

/**
 * The sequencing of a two-way capture.
 *
 * Every test here stands for a failure that a green build did not catch and a
 * code review did: a refused microphone taking the whole meeting down, a dead
 * inbound leg leaving a recording indicator lit over nothing, a teardown
 * re-entering itself, and the transcript being wiped at the exact moment
 * something went wrong. None of them are visible from the type system and none
 * of them would show up without a meeting to run.
 */

const settings = (overrides: Partial<CaptureSettings> = {}): CaptureSettings => ({
  languagePair: { source: 'en', target: 'vi' },
  voice: { speak: true, gender: 'female', speed: 1, volume: 1 },
  outboundVoice: { gender: 'male', speed: 1 },
  apiBaseUrl: 'http://localhost:3000',
  reportMetrics: false,
  outbound: false,
  micProcessing: DEFAULT_MIC_PROCESSING,
  ...overrides,
});

describe('MeetingCapture', () => {
  describe('starting', () => {
    it('makes the meeting audible before it waits on the microphone prompt', async () => {
      // `tabCapture` mutes the tab, so between opening the stream and connecting
      // the passthrough the user hears nothing. The permission prompt in between
      // waits for a human, which is seconds of silence, not milliseconds.
      const h = harness();
      await new MeetingCapture(h.deps).begin('stream-1', settings({ outbound: true }));

      expect(h.events.indexOf('passthrough')).toBeLessThan(h.events.indexOf('microphone'));
    });

    it('translates the user with the reverse of the meeting language pair', async () => {
      const h = harness();
      await new MeetingCapture(h.deps).begin('stream-1', settings({ outbound: true }));

      expect(h.sessions.inbound!.deps.languagePair).toEqual({ source: 'en', target: 'vi' });
      expect(h.sessions.outbound!.deps.languagePair).toEqual({ source: 'vi', target: 'en' });
    });

    it('starts the meeting leg on a detect pair as chosen, and the user leg declared', async () => {
      const h = harness();
      await new MeetingCapture(h.deps).begin(
        'stream-1',
        settings({ outbound: true, languagePair: { source: 'detect', target: 'vi' } }),
      );

      expect(h.sessions.inbound!.startOptions?.languagePair).toEqual({
        source: 'detect',
        target: 'vi',
      });
      expect(h.sessions.outbound!.startOptions?.languagePair).toEqual({
        source: 'vi',
        target: 'en',
      });
      expect(h.sessions.outbound!.deps.languagePair).toEqual({ source: 'vi', target: 'en' });
    });

    it("starts each leg with its own language's voice", async () => {
      const h = harness();
      await new MeetingCapture(h.deps).begin(
        'stream-1',
        settings({
          outbound: true,
          voice: { speak: false, gender: 'female', voice: 'vi-1', speed: 1.25, volume: 0.5 },
          outboundVoice: { gender: 'male', speed: 0.75 },
        }),
      );

      expect(h.sessions.inbound!.startOptions).toMatchObject({
        voiceGender: 'female',
        voiceOutput: false,
        voice: 'vi-1',
        speed: 1.25,
      });
      // Always spoken, and with no token chosen none is sent.
      expect(h.sessions.outbound!.startOptions).toMatchObject({
        voiceGender: 'male',
        voiceOutput: true,
        speed: 0.75,
      });
      expect(h.sessions.outbound!.startOptions).not.toHaveProperty('voice');
    });

    it('opens no microphone and no second session when outbound is off', async () => {
      const h = harness();
      await new MeetingCapture(h.deps).begin('stream-1', settings({ outbound: false }));

      expect(h.microphones).toHaveLength(0);
      expect(h.sessions.outbound).toBeUndefined();
      expect(h.events).not.toContain('microphone');
    });
  });

  describe('the language-mismatch hint', () => {
    it('is asked for on the meeting leg only, and kept across a voice change', async () => {
      const h = harness();
      const capture = new MeetingCapture(h.deps);
      await capture.begin('stream-1', settings({ outbound: true }));

      expect(h.sessions.inbound!.startOptions?.languageMismatchHint).toBe(true);
      expect(h.sessions.outbound!.startOptions).not.toHaveProperty('languageMismatchHint');

      const current = settings();
      capture.setVoice({ ...current.voice, speed: 1.5 }, current.outboundVoice);
      expect(h.sessions.inbound!.reconfigured.at(-1)?.languageMismatchHint).toBe(true);
    });

    it('passes the meeting leg’s hint on, and keeps it out of the transcript', async () => {
      const h = harness();
      const hints: unknown[] = [];
      h.deps.onLanguageMismatch = (hint) => hints.push(hint);
      await new MeetingCapture(h.deps).begin('stream-1', settings({ outbound: true }));
      const before = h.transcripts.length;

      const event = {
        type: 'server.language.mismatch',
        detected: 'vi',
        languagePair: { source: 'en', target: 'vi' },
      } as const;
      h.sessions.inbound!.deps.onServerEvent(event);
      // The user's own leg never asked; a hint there is not passed on.
      h.sessions.outbound!.deps.onServerEvent(event);

      expect(hints).toEqual([{ detected: 'vi', languagePair: { source: 'en', target: 'vi' } }]);
      expect(h.transcripts.length).toBe(before);
    });
  });

  describe('mic processing', () => {
    // Both microphones a capture opens follow the stored choice: the one that
    // feeds the translator and the one that measures echo.
    it('opens both microphones with the stored processing choice', async () => {
      const h = harness();
      const openMicrophone = vi.fn(h.deps.openMicrophone);
      const createEcho = vi.fn(h.deps.createEcho);
      h.deps.openMicrophone = openMicrophone;
      h.deps.createEcho = createEcho;
      const micProcessing = { ...DEFAULT_MIC_PROCESSING, echoCancellation: false };

      await new MeetingCapture(h.deps).begin(
        'stream-1',
        settings({ outbound: true, micProcessing }),
      );

      expect(openMicrophone).toHaveBeenCalledWith(expect.anything(), {
        echoCancellation: false,
        noiseSuppression: true,
        autoGainControl: true,
      });
      expect(createEcho).toHaveBeenCalledTimes(1);
      expect(createEcho.mock.calls[0]![0].micProcessing.echoCancellation).toBe(false);
    });
  });

  describe('a microphone the user refuses', () => {
    it('leaves the meeting translating and blames the right leg', async () => {
      const h = harness();
      h.microphoneError.current = new Error('Permission denied');
      const capture = new MeetingCapture(h.deps);

      await capture.begin('stream-1', settings({ outbound: true }));

      expect(capture.isCapturing).toBe(true);
      expect(h.sessions.inbound!.stopped).toBe(0);
      expect(h.tabStream.stopped).toBe(false);
      expect(h.context.closed).toBe(0);

      const status = h.statuses[h.statuses.length - 1]!;
      // The browser's English is for a developer; the reader gets this leg's sentence.
      expect(status.errors.outbound).toBe(t('extension.error.microphoneFailed'));
      expect(status.errors.inbound).toBeUndefined();
      expect(status.outbound).toBe('off');
    });

    it('shows the blocked-microphone sentence the extension wrote, as written', async () => {
      const h = harness();
      h.microphoneError.current = new ReaderFacingError(microphoneBlockedMessage());
      const capture = new MeetingCapture(h.deps);

      await capture.begin('stream-1', settings({ outbound: true }));

      expect(h.statuses.at(-1)!.errors.outbound).toBe(microphoneBlockedMessage());
    });
  });

  describe('a leg that dies on its own', () => {
    it('ends the capture when the inbound one goes', async () => {
      // Losing this leg means the capture is translating nothing at all.
      // Leaving it running holds a recording indicator over a dead pipeline.
      const h = harness();
      const capture = new MeetingCapture(h.deps);
      await capture.begin('stream-1', settings({ outbound: true }));

      h.sessions.inbound!.dropConnection();
      await Promise.resolve();

      expect(capture.isCapturing).toBe(false);
      expect(h.tabStream.stopped).toBe(true);
      expect(h.microphones[0]!.stopped).toBe(1);
      expect(h.context.closed).toBe(1);
    });

    it('keeps the meeting when the outbound one goes', async () => {
      // The mirror image, and the reason the two are not symmetric: the meeting's
      // audio only reaches the user through the graph in this context. Tearing it
      // down here would silence the call over a microphone failure.
      const h = harness();
      const capture = new MeetingCapture(h.deps);
      await capture.begin('stream-1', settings({ outbound: true }));

      h.sessions.outbound!.dropConnection();
      await Promise.resolve();

      expect(capture.isCapturing).toBe(true);
      expect(h.context.closed).toBe(0);
      expect(h.tabStream.stopped).toBe(false);
      expect(h.sessions.inbound!.stopped).toBe(0);
      // The microphone is this leg's alone; holding it open would keep the
      // recording indicator lit for something that has stopped.
      expect(h.microphones[0]!.stopped).toBe(1);

      const status = h.statuses[h.statuses.length - 1]!;
      expect(status.capturing).toBe(true);
      expect(status.outbound).toBe('off');
      expect(status.errors.outbound).toBe(t('common.realtime.connectionLost'));
    });

    it('does not close the context twice when teardown re-enters itself', async () => {
      // `end()` stops the inbound session, which announces itself, which calls
      // `end()`. Without the guard that is a second teardown of a context that is
      // already closed.
      const h = harness();
      const capture = new MeetingCapture(h.deps);
      await capture.begin('stream-1', settings({ outbound: true }));

      await capture.stop();

      expect(h.context.closed).toBe(1);
      expect(h.tabStream.tracks[0]!.stopped).toBe(1);
      expect(h.microphones[0]!.stopped).toBe(1);
    });
  });

  describe('the transcript', () => {
    it('survives the leg that produced it', async () => {
      // A dropped socket is exactly when the user wants to read what was said.
      const h = harness();
      const capture = new MeetingCapture(h.deps);
      await capture.begin('stream-1', settings({ outbound: true }));

      h.sessions.inbound!.deps.onServerEvent({
        type: 'server.transcript.partial',
        sessionId: 's1',
        text: 'hello there',
        speaker: 'speaker_a',
        languagePair: { source: 'en', target: 'vi' },
      });
      h.sessions.outbound!.dropConnection();
      await Promise.resolve();

      const lines = h.transcripts[h.transcripts.length - 1]!;
      expect(lines.map((line) => line.sourceText)).toContain('hello there');
    });
  });

  describe('the microphone gate', () => {
    it('stays shut while either leg is still audible', async () => {
      // The failure this prevents: the outbound turn draining 200ms after the
      // inbound one starts reports "nothing is playing", the gate opens, and on a
      // loudspeaker the microphone hears the inbound translation and translates
      // it back.
      const h = harness();
      await new MeetingCapture(h.deps).begin('stream-1', settings({ outbound: true }));
      const microphone = h.microphones[0]!;

      h.sessions.inbound!.deps.onSounding(true);
      h.sessions.outbound!.deps.onSounding(true);
      expect(microphone.suppressed).toBe(true);

      h.sessions.outbound!.deps.onSounding(false);
      expect(microphone.suppressed).toBe(true);

      h.sessions.inbound!.deps.onSounding(false);
      expect(microphone.suppressed).toBe(false);
    });

    it('shuts the microphone when the meeting client mutes it', async () => {
      // Speech the user believes is private must never be captured, translated,
      // or handed to the page.
      const h = harness();
      const capture = new MeetingCapture({
        ...h.deps,
        createPageSink: () => ({
          enqueue: () => {},
          isPlayingTurn: () => false,
          isPlaying: false,
          stop: () => {},
          stopTurn: () => {},
        }),
      });
      await capture.begin('stream-1', settings({ outbound: true }), true);

      capture.setTransmitting(false);

      expect(h.microphones[0]!.suppressed).toBe(true);
    });

    it('measures echo against audible inbound playback only', async () => {
      // `isBusy` opens when the REMOTE speaker starts talking, before a single
      // translated sample exists, so anything the user said in that window would
      // be counted as our own translation coming back.
      const h = harness();
      await new MeetingCapture(h.deps).begin('stream-1', settings({ outbound: true }));
      const echo = h.echoes[0]!;

      h.sessions.inbound!.deps.onBusy(true);
      expect(echo.isPlaying()).toBe(false);

      h.sessions.inbound!.deps.onSounding(true);
      expect(echo.isPlaying()).toBe(true);

      h.sessions.outbound!.deps.onSounding(true);
      h.sessions.inbound!.deps.onSounding(false);
      expect(echo.isPlaying()).toBe(false);
    });
  });

  describe('speaking into the meeting', () => {
    const sending = () => {
      const h = harness();
      const sent: string[] = [];
      const sink = {
        enqueue: () => sent.push('audio'),
        isPlayingTurn: () => false,
        get isPlaying() {
          return false;
        },
        stop: () => sent.push('stop'),
        stopTurn: () => sent.push('stopTurn'),
      };
      h.deps.createPageSink = () => sink;
      return { h, sent, capture: new MeetingCapture(h.deps) };
    };

    it('only sends into a page that carries the patch', async () => {
      const unpatched = sending();
      await unpatched.capture.begin('stream-1', settings({ outbound: true }), false);
      expect(unpatched.h.statuses.at(-1)!.outbound).toBe('monitor');

      const patched = sending();
      await patched.capture.begin('stream-1', settings({ outbound: true }), true);
      // Muted until the page says otherwise — see the next test.
      expect(patched.h.statuses.at(-1)!.outbound).toBe('muted');
    });

    it('ends the capture when the captured tab goes away', async () => {
      // Reloading the meeting page ends the tab's captured track, and nothing
      // downstream notices on its own: the microphone lives in the offscreen
      // document and keeps producing transcript, so the overlay went on reporting
      // a healthy two-way capture over a dead one. Worse, the page-world patch
      // arrives with the NEW document while `sending` was fixed at the previous
      // `begin` — so the user's speech was transcribed, shown to them, and sent
      // nowhere, with nothing on screen saying so.
      const h = sending();
      await h.capture.begin('stream-1', settings({ outbound: true }), false);
      expect(h.h.statuses.at(-1)!.outbound).toBe('monitor');

      h.h.tabStream.getTracks()[0]!.end();
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(h.h.statuses.at(-1)!.capturing).toBe(false);
      expect(h.h.microphones[0]!.stopped).toBe(1);
    });

    it('assumes muted until the page says otherwise', async () => {
      // The page world starts when the PAGE loads and reports on change; the
      // offscreen document starts later, when the user invokes capture. Assuming
      // the client is transmitting would mean sending the first sentences of a
      // call the user may have muted.
      const h = sending();
      await h.capture.begin('stream-1', settings({ outbound: true }), true);

      expect(h.h.microphones[0]!.suppressed).toBe(true);
      expect(h.h.statuses.at(-1)!.outbound).toBe('muted');
    });

    it('opens the microphone once the page reports the client transmitting', async () => {
      const h = sending();
      await h.capture.begin('stream-1', settings({ outbound: true }), true);

      h.capture.setTransmitting(true);

      expect(h.h.microphones[0]!.suppressed).toBe(false);
      expect(h.h.statuses.at(-1)!.outbound).toBe('sending');
    });

    it('stops capturing and drops audio in flight when the client mutes', async () => {
      // The privacy rule: a user who mutes to say something private must not
      // have it captured, translated, or handed to the page.
      const h = sending();
      await h.capture.begin('stream-1', settings({ outbound: true }), true);
      h.capture.setTransmitting(true);
      h.sent.length = 0;

      h.capture.setTransmitting(false);

      expect(h.h.microphones[0]!.suppressed).toBe(true);
      expect(h.sent).toContain('stop');
      expect(h.h.statuses.at(-1)!.outbound).toBe('muted');
    });

    it('does not gate the microphone on its own translation once it is sending', async () => {
      // That audio plays in the meeting, not on these speakers, so there is no
      // path back into this microphone to protect against — and gating anyway
      // would mute the user for the length of every sentence they speak.
      const h = sending();
      await h.capture.begin('stream-1', settings({ outbound: true }), true);
      h.capture.setTransmitting(true);

      h.h.sessions.outbound!.deps.onSounding(true);

      expect(h.h.microphones[0]!.suppressed).toBe(false);
    });
  });

  describe('ducking the meeting', () => {
    it('follows the inbound leg and ignores the outbound one', async () => {
      // Ducking lowers what the USER is listening to. Their own translation is a
      // monitor of what the other participants will hear, so quietening the
      // meeting under it is wrong in every phase.
      const h = harness();
      await new MeetingCapture(h.deps).begin('stream-1', settings({ outbound: true }));
      const gain = h.context.gains[0]!;
      const before = [...gain.targets];

      h.sessions.outbound!.deps.onBusy(true);
      expect(gain.targets).toEqual(before);

      h.sessions.inbound!.deps.onBusy(true);
      expect(gain.targets.length).toBeGreaterThan(before.length);
    });
  });

  describe('speak off', () => {
    it('asks the server for no speech and never lowers the meeting', async () => {
      // `busy` opens with the turn, not with sound: ducking on it with nothing to
      // say would put the meeting at a fifth of its volume for every turn.
      const h = harness();
      const muted = { speak: false, gender: 'female', speed: 1, volume: 1 } as const;
      await new MeetingCapture(h.deps).begin(
        'stream-1',
        settings({ outbound: true, voice: muted }),
      );
      const duck = h.context.gains[0]!;
      const before = [...duck.targets];

      expect(h.sessions.inbound!.startOptions?.voiceOutput).toBe(false);
      // The user's own leg still speaks: it exists to be heard.
      expect(h.sessions.outbound!.startOptions?.voiceOutput).toBe(true);
      expect(h.sessions.outbound!.startOptions).toMatchObject({ voiceGender: 'male', speed: 1 });

      h.sessions.inbound!.deps.onBusy(true);
      h.sessions.inbound!.deps.onBusy(false);
      expect(duck.targets).toEqual(before);
    });

    it('lets a held duck go when speak is turned off mid-call', async () => {
      vi.useFakeTimers();
      try {
        const h = harness();
        const capture = new MeetingCapture(h.deps);
        const current = settings();
        await capture.begin('stream-1', current);
        const duck = h.context.gains[0]!;
        h.sessions.inbound!.deps.onBusy(true);
        expect(duck.targets.at(-1)).toBeLessThan(1);

        capture.setVoice({ ...current.voice, speak: false }, current.outboundVoice);
        vi.runAllTimers();
        expect(duck.targets.at(-1)).toBe(1);
        // And the next turn opening does not duck again.
        h.sessions.inbound!.deps.onBusy(true);
        expect(duck.targets.at(-1)).toBe(1);
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe('a voice change mid-call', () => {
    it('reconfigures each leg once, from its next turn, without a restart', async () => {
      const h = harness();
      const capture = new MeetingCapture(h.deps);
      const hints = { topic: 'standup' };
      h.deps.loadContextHints = () => Promise.resolve(hints);
      const current = settings({
        outbound: true,
        voice: { speak: true, gender: 'female', voice: 'vi-1', speed: 1, volume: 1 },
      });
      await capture.begin('stream-1', current);
      const { inbound, outbound } = h.sessions;

      capture.setVoice(
        { speak: true, gender: 'male', speed: 1.5, volume: 1 },
        { gender: 'female', voice: 'en-2', speed: 0.75 },
      );

      expect(inbound!.started).toBe(1);
      expect(inbound!.stopped).toBe(0);
      expect(outbound!.started).toBe(1);
      expect(outbound!.stopped).toBe(0);
      expect(inbound!.reconfigured).toHaveLength(1);
      // Whole options with only the voice replaced; the cleared token is gone.
      expect(inbound!.reconfigured[0]).toEqual({
        languagePair: { source: 'en', target: 'vi' },
        voiceGender: 'male',
        voiceOutput: true,
        speed: 1.5,
        hints,
        languageMismatchHint: true,
      });
      expect(outbound!.reconfigured).toEqual([
        {
          languagePair: { source: 'vi', target: 'en' },
          voiceGender: 'female',
          voiceOutput: true,
          voice: 'en-2',
          speed: 0.75,
          hints,
        },
      ]);
    });

    it("moves only the meeting translation's volume, and reconfigures nothing", async () => {
      const h = harness();
      const capture = new MeetingCapture(h.deps);
      const current = settings({ outbound: true });
      await capture.begin('stream-1', current);
      const { inbound, outbound } = h.sessions;
      expect(inbound!.deps.volume).toBe(1);
      expect(outbound!.deps.volume).toBe(1);

      capture.setVoice({ ...current.voice, volume: 0.3 }, current.outboundVoice);

      expect(inbound!.volumes).toEqual([0.3]);
      // The user's own leg is never turned down: the people hearing it in the
      // meeting set their own level.
      expect(outbound!.volumes).toEqual([]);
      expect(inbound!.reconfigured).toHaveLength(0);
      expect(outbound!.reconfigured).toHaveLength(0);
    });

    it("builds the meeting translation at its stored volume and the user's own at full", async () => {
      const h = harness();
      await new MeetingCapture(h.deps).begin(
        'stream-1',
        settings({
          outbound: true,
          voice: { speak: true, gender: 'female', speed: 1, volume: 0.4 },
          outboundVoice: { gender: 'male', speed: 1 },
        }),
      );
      expect(h.sessions.inbound!.deps.volume).toBe(0.4);
      expect(h.sessions.outbound!.deps.volume).toBe(1);
    });

    it('starts both legs with a voice chosen while the capture was still starting', async () => {
      const h = harness();
      const capture = new MeetingCapture(h.deps);
      let releaseHints: (value: undefined) => void = () => undefined;
      h.deps.loadContextHints = () =>
        new Promise<undefined>((resolve) => {
          releaseHints = resolve;
        });
      const current = settings({ outbound: true });
      const starting = capture.begin('stream-1', current);
      await Promise.resolve();

      capture.setVoice(
        { speak: true, gender: 'male', voice: 'vi-9', speed: 1.25, volume: 0.5 },
        { gender: 'male', voice: 'en-9', speed: 0.75 },
      );
      releaseHints(undefined);
      await starting;

      const { inbound, outbound } = h.sessions;
      expect(inbound!.startOptions).toMatchObject({
        voiceGender: 'male',
        voice: 'vi-9',
        speed: 1.25,
      });
      expect(inbound!.deps.volume).toBe(0.5);
      expect(outbound!.startOptions).toMatchObject({
        voiceGender: 'male',
        voice: 'en-9',
        speed: 0.75,
      });
      expect(inbound!.reconfigured).toHaveLength(0);
    });

    it('is a no-op when nothing is capturing', () => {
      const h = harness();
      const current = settings();
      expect(() =>
        new MeetingCapture(h.deps).setVoice(current.voice, current.outboundVoice),
      ).not.toThrow();
    });
  });

  describe('AI Context hints', () => {
    it("the selected context's hints reach LegRunner.start", async () => {
      const h = harness();
      const hints = { topic: 'quarterly planning' };
      h.deps.loadContextHints = () => Promise.resolve(hints);

      await new MeetingCapture(h.deps).begin('stream-1', settings({ outbound: true }));

      expect(h.sessions.inbound!.startOptions?.hints).toBe(hints);
    });

    it('both legs receive the SAME hints object', async () => {
      // The whole point of resolving hints once per capture rather than once
      // per leg: one settings object, two concurrent sessions, reversed
      // language pairs, one dictionary that is correct in both because its entries
      // are keyed by language rather than by role.
      const h = harness();
      h.deps.loadContextHints = () => Promise.resolve({ hotwords: ['Chatofy'] });

      await new MeetingCapture(h.deps).begin('stream-1', settings({ outbound: true }));

      expect(h.sessions.inbound!.startOptions?.hints).toBe(
        h.sessions.outbound!.startOptions?.hints,
      );
    });

    it('a rejected hints lookup starts the meeting with no hints rather than failing it', async () => {
      const h = harness();
      h.deps.loadContextHints = () => Promise.reject(new Error('network down'));

      const capture = new MeetingCapture(h.deps);
      await expect(
        capture.begin('stream-1', settings({ outbound: true })),
      ).resolves.toBeUndefined();

      expect(capture.isCapturing).toBe(true);
      expect(h.sessions.inbound!.startOptions?.hints).toBeUndefined();
    });

    it('resolves no hints at all when no loader is wired', async () => {
      const h = harness();

      await new MeetingCapture(h.deps).begin('stream-1', settings());

      expect(h.sessions.inbound!.startOptions?.hints).toBeUndefined();
    });
  });

  describe('a stop that arrives mid-start', () => {
    it('abandons the graph instead of installing it behind the stop', async () => {
      // The window is the microphone permission prompt, which waits for a human.
      // A graph installed after the stop is a microphone and a tab capture with
      // nothing left holding a reference to either.
      const h = harness();
      const capture = new MeetingCapture(h.deps);

      const starting = capture.begin('stream-1', settings({ outbound: true }));
      await capture.stop();
      await starting.catch(() => undefined);

      expect(capture.isCapturing).toBe(false);
      expect(h.context.closed).toBeGreaterThan(0);
      expect(h.tabStream.stopped).toBe(true);
      for (const microphone of h.microphones) expect(microphone.stopped).toBe(1);
    });
  });
});
