import { describe, expect, it } from 'vitest';
import type { OverlayState } from './messages';
import {
  MAX_OVERLAY_LINES,
  OverlayPublisher,
  type OverlayPublisherDeps,
} from './overlay-publisher';

/**
 * What the overlay is told, and what it is never allowed to lose.
 *
 * Each test here stands for something a user would see and misread: a shortcut
 * hint dropped from a push, so someone in a toolbar-less call window has no way
 * to stop; a capture error wiped by an unrelated status update; the previous
 * meeting's transcript rendered into the next one's overlay.
 */
function harness() {
  const rendered: { tabId: number; state: OverlayState }[] = [];
  let menuRefreshes = 0;
  const patchedTabs = new Set<number>();
  const deps: OverlayPublisherDeps = {
    render: (tabId, state) => rendered.push({ tabId, state }),
    refreshMenuTitle: () => {
      menuRefreshes += 1;
    },
    patchedFor: (tabId) => (tabId === null ? undefined : patchedTabs.has(tabId)),
  };
  return {
    rendered,
    patchedTabs,
    menuRefreshes: () => menuRefreshes,
    publisher: new OverlayPublisher(deps),
    last: () => rendered[rendered.length - 1]?.state,
  };
}

const line = (text: string) => ({ id: text, speaker: 'them', text }) as never;

describe('OverlayPublisher', () => {
  describe('the answer to a query', () => {
    it('carries the hints learned since the last publish', () => {
      // A restarted worker learns all three without publishing anything.
      const h = harness();
      h.publisher.setSignedIn(false);
      h.publisher.setShortcut('Alt+Shift+C');

      expect(h.publisher.current.signedIn).toBe(false);
      expect(h.publisher.current.shortcut).toBe('Alt+Shift+C');
      expect(h.rendered).toHaveLength(0);
    });
  });

  describe('a one-off expand', () => {
    it('rides on that render only and is never held', () => {
      const h = harness();
      h.publisher.setTarget(7);

      h.publisher.republish({ expand: true });
      expect(h.last()?.expand).toBe(true);
      expect(h.publisher.current.expand).toBeUndefined();

      h.publisher.republish();
      expect(h.last()?.expand).toBeUndefined();
    });

    it('is suppressed with every other render while capture is unknown', () => {
      const h = harness();
      h.publisher.setTarget(7);
      h.publisher.markCaptureUnknown();

      h.publisher.republish({ expand: true });

      expect(h.rendered).toHaveLength(0);
    });
  });

  describe('where renders go', () => {
    it('sends nothing while no tab is being captured', () => {
      const h = harness();

      h.publisher.publish(OverlayPublisher.blank());

      expect(h.rendered).toHaveLength(0);
    });

    it('still renames the menu item when there is no tab to render to', () => {
      const h = harness();

      h.publisher.publish(OverlayPublisher.blank());

      // A state change renames the item even with nowhere to push a render.
      expect(h.menuRefreshes()).toBe(1);
    });

    it('sends to the tab the worker named', () => {
      const h = harness();
      h.publisher.setTarget(7);

      h.publisher.publish(OverlayPublisher.blank());

      expect(h.rendered[0]!.tabId).toBe(7);
    });
  });

  describe('decorations ride along on every push', () => {
    it('carries the shortcut the worker learned', () => {
      const h = harness();
      h.publisher.setTarget(1);
      h.publisher.setShortcut('Alt+Shift+C');

      h.publisher.applyTranscript([line('hello')]);

      // The overlay is the only surface that can tell someone in a window with
      // no toolbar how to stop, and it cannot ask Chrome itself.
      expect(h.last()!.shortcut).toBe('Alt+Shift+C');
    });

    it('carries settings and patched state through an unrelated update', () => {
      const h = harness();
      h.publisher.setTarget(1);
      h.publisher.setSettings({
        languagePair: { source: 'en', target: 'vi' },
        voice: { speak: true, gender: 'female', speed: 1, volume: 1 },
        outbound: true,
      });
      h.patchedTabs.add(1);

      h.publisher.applyStatus({ capturing: true, outbound: 'on', errors: {} } as never);

      expect(h.last()!.patched).toBe(true);
      expect(h.last()!.settings?.languagePair).toEqual({ source: 'en', target: 'vi' });
    });

    it('asks again at publish time, so a newly patched tab is not stale', () => {
      const h = harness();
      h.publisher.setTarget(1);
      h.publisher.applyTranscript([line('one')]);

      h.patchedTabs.add(1);
      h.publisher.republish();

      expect(h.rendered).toHaveLength(2);
      expect(h.last()!.lines).toHaveLength(1);
      expect(h.last()!.patched).toBe(true);
    });
  });

  describe('applyStatus', () => {
    it('keeps the worker capture error while replacing the leg errors', () => {
      const h = harness();
      h.publisher.setTarget(1);
      h.publisher.publishCaptureError('tab went away');

      h.publisher.applyStatus({
        capturing: true,
        outbound: 'on',
        errors: { outbound: 'mic refused' },
      } as never);

      expect(h.last()!.errors.capture).toBe('tab went away');
      expect(h.last()!.errors.outbound).toBe('mic refused');
    });

    it('keeps the transcript already on screen', () => {
      const h = harness();
      h.publisher.setTarget(1);
      h.publisher.applyTranscript([line('a'), line('b')]);

      h.publisher.applyStatus({ capturing: true, outbound: 'off', errors: {} } as never);

      expect(h.last()!.lines).toHaveLength(2);
    });
  });

  describe('applyTranscript', () => {
    it('keeps only the newest lines', () => {
      const h = harness();
      h.publisher.setTarget(1);
      const many = Array.from({ length: MAX_OVERLAY_LINES + 10 }, (_, i) => line(`l${i}`));

      h.publisher.applyTranscript(many);

      expect(h.last()!.lines).toHaveLength(MAX_OVERLAY_LINES);
      // Newest last: the oldest ten are the ones dropped.
      expect(h.last()!.lines[0]).toEqual(many[10]);
    });

    it('leaves capture state and errors alone', () => {
      const h = harness();
      h.publisher.setTarget(1);
      h.publisher.applyStatus({ capturing: true, outbound: 'on', errors: {} } as never);

      h.publisher.applyTranscript([line('x')]);

      expect(h.last()!.capturing).toBe(true);
      expect(h.last()!.outbound).toBe('on');
    });
  });

  describe('reset', () => {
    it('drops the previous meeting transcript before the next one renders', () => {
      const h = harness();
      h.publisher.setTarget(1);
      h.publisher.applyTranscript([line('from meeting A')]);

      h.publisher.reset();
      h.publisher.setTarget(2);
      h.publisher.publish(OverlayPublisher.blank());

      // Capturing A, stopping, then capturing B in another tab used to render
      // A's lines into B's overlay — and hand them to B's popup too.
      expect(h.last()!.lines).toHaveLength(0);
    });

    it('does not render on its own', () => {
      const h = harness();
      h.publisher.setTarget(1);

      h.publisher.reset();

      expect(h.rendered).toHaveLength(0);
    });
  });

  describe('publishStopped', () => {
    it('clears capture but keeps the transcript readable', () => {
      const h = harness();
      h.publisher.setTarget(1);
      h.publisher.applyTranscript([line('said something')]);

      h.publisher.publishStopped();

      expect(h.last()!.capturing).toBe(false);
      expect(h.last()!.outbound).toBe('off');
      expect(h.last()!.lines).toHaveLength(1);
    });
  });

  describe('publishError', () => {
    it('opens the panel on that render only when asked to', () => {
      const h = harness();
      h.publisher.setTarget(1);

      h.publisher.publishError('capture', 'read the notice', { expand: true });
      expect(h.last()!.expand).toBe(true);
      expect(h.publisher.current.expand).toBeUndefined();
    });

    it('merges into the errors already showing', () => {
      const h = harness();
      h.publisher.setTarget(1);
      h.publisher.publishCaptureError('capture failed');

      h.publisher.publishError('relay', 'relay failed');

      expect(h.last()!.errors.capture).toBe('capture failed');
      expect(h.last()!.errors.relay).toBe('relay failed');
    });

    it('carries a server refusal message verbatim, not the wire code behind it', () => {
      // `language_unavailable` reaches this class as whatever sentence the API
      // wrote for `SpeechLanguageSupport.refusal` — never as its code, and never
      // rewritten into something generic like "upstream error".
      const h = harness();
      h.publisher.setTarget(1);

      h.publisher.applyStatus({
        capturing: true,
        outbound: 'on',
        errors: { outbound: 'This server cannot speak en right now' },
      } as never);

      expect(h.last()!.errors.outbound).toBe('This server cannot speak en right now');
    });
  });

  describe('the relay slot', () => {
    /**
     * The worker's relay failures used to share `outbound` with the offscreen
     * document, whose every status push replaced that slot — so a mute toggle
     * wiped a relay banner that was still true, and the next failure brought it
     * back: a blink, for as long as the relay stayed broken.
     */
    it('survives a status push, alongside the capture error', () => {
      const h = harness();
      h.publisher.setTarget(1);
      h.publisher.publishCaptureError('tab went away');
      h.publisher.publishError('relay', 'meeting tab lost');

      h.publisher.applyStatus({
        capturing: true,
        outbound: 'on',
        errors: { outbound: 'mic refused' },
      } as never);

      expect(h.last()!.errors).toMatchObject({
        capture: 'tab went away',
        relay: 'meeting tab lost',
        outbound: 'mic refused',
      });
    });

    it('stays when a status push without errors clears outbound', () => {
      const h = harness();
      h.publisher.setTarget(1);
      h.publisher.applyStatus({
        capturing: true,
        outbound: 'on',
        errors: { outbound: 'mic refused' },
      } as never);
      h.publisher.publishError('relay', 'meeting tab lost');

      h.publisher.applyStatus({ capturing: true, outbound: 'on', errors: {} } as never);

      expect(h.last()!.errors.outbound).toBeUndefined();
      expect(h.last()!.errors.relay).toBe('meeting tab lost');
    });

    it('goes with the capture when a status says nothing is capturing', () => {
      // A relay failure is about a running capture; it must not outlive it.
      const h = harness();
      h.publisher.setTarget(1);
      h.publisher.applyStatus({ capturing: true, outbound: 'sending', errors: {} } as never);
      h.publisher.publishError('relay', 'meeting tab lost');

      h.publisher.applyStatus({ capturing: false, outbound: 'off', errors: {} } as never);

      expect(h.last()!.errors.relay).toBeUndefined();
    });

    it('clears on clearError, keeping the other slots', () => {
      const h = harness();
      h.publisher.setTarget(1);
      h.publisher.publishCaptureError('tab went away');
      h.publisher.publishError('relay', 'meeting tab lost');

      h.publisher.clearError('relay');

      expect(h.last()!.errors.relay).toBeUndefined();
      expect(h.last()!.errors.capture).toBe('tab went away');
    });

    it('publishes nothing when cleared while already empty', () => {
      // Recovery is checked once per relayed audio frame; a healthy relay must
      // not push a render for each one.
      const h = harness();
      h.publisher.setTarget(1);
      h.publisher.applyStatus({ capturing: true, outbound: 'on', errors: {} } as never);
      const before = h.rendered.length;

      h.publisher.clearError('relay');

      expect(h.rendered).toHaveLength(before);
    });

    it.each([
      ['a stop', (p: OverlayPublisher) => p.publishStopped()],
      ['a capture error', (p: OverlayPublisher) => p.publishCaptureError('gone')],
      [
        'a new capture',
        (p: OverlayPublisher) => {
          p.reset();
          p.republish();
        },
      ],
    ])('is cleared by %s', (_, act) => {
      const h = harness();
      h.publisher.setTarget(1);
      h.publisher.publishError('relay', 'meeting tab lost');

      act(h.publisher);

      expect(h.last()!.errors.relay).toBeUndefined();
    });
  });

  describe('while it does not know whether a capture is running', () => {
    /**
     * The worker is killed after about thirty seconds of quiet; the offscreen
     * document holding the audio graph is not. So a restarted worker can be
     * publishing into a meeting that is still being recorded while believing
     * nothing is — and the recording indicator would come down.
     *
     * Each test here is a path that publishes during that window.
     */
    const status = (capturing: boolean) => ({
      capturing,
      outbound: 'off' as const,
      errors: {},
      backlogTurns: 0,
      echoEvents: 0,
    });

    it('does not tell a tab that nothing is being captured', () => {
      const h = harness();
      h.publisher.setTarget(1);
      h.publisher.markCaptureUnknown();

      h.publisher.publishStopped();

      expect(h.rendered).toHaveLength(0);
    });

    it('still renders a state that says a capture IS running', () => {
      const h = harness();
      h.publisher.setTarget(1);
      h.publisher.markCaptureUnknown();

      h.publisher.applyStatus(status(true));

      expect(h.last()!.capturing).toBe(true);
    });

    it('keeps the suppressed state, so the next push is built on it', () => {
      const h = harness();
      h.publisher.setTarget(1);
      h.publisher.markCaptureUnknown();
      h.publisher.applyTranscript([line('said while we were guessing')]);

      // The transcript push was suppressed; the answer arrives and carries it.
      h.publisher.applyStatus(status(true));

      expect(h.last()!.lines).toHaveLength(1);
    });

    it('stops guessing once the offscreen document answers', () => {
      const h = harness();
      h.publisher.setTarget(1);
      h.publisher.markCaptureUnknown();
      h.publisher.applyStatus(status(false));

      h.publisher.publishStopped();

      // Two renders, not zero: the answer itself, and the ordinary push after it.
      expect(h.rendered).toHaveLength(2);
      expect(h.last()!.capturing).toBe(false);
    });

    it('makes a pulled answer wait, not just a pushed one', async () => {
      // The suppression in `publish` cannot reach a `query`, which is answered
      // from held state. A content script loading inside the window would be
      // handed `capturing: false` and hide the indicator on a live meeting.
      const h = harness();
      h.publisher.setTarget(1);
      h.publisher.markCaptureUnknown();

      let answered = false;
      void h.publisher.whenCaptureKnown().then(() => {
        answered = true;
      });
      await Promise.resolve();
      expect(answered).toBe(false);

      h.publisher.applyStatus(status(true));
      await h.publisher.whenCaptureKnown();
      expect(answered).toBe(true);
    });

    it('does not make anyone wait when it was never guessing', async () => {
      const h = harness();
      await expect(h.publisher.whenCaptureKnown()).resolves.toBeUndefined();
    });

    it('stops guessing when there was no document to ask', () => {
      const h = harness();
      h.publisher.setTarget(1);
      h.publisher.markCaptureUnknown();

      h.publisher.clearCaptureUnknown();
      h.publisher.publishStopped();

      expect(h.last()!.capturing).toBe(false);
    });

    it('renames the context menu even while suppressing the render', () => {
      const h = harness();
      h.publisher.setTarget(1);
      h.publisher.markCaptureUnknown();
      const before = h.menuRefreshes();

      h.publisher.publishStopped();

      expect(h.menuRefreshes()).toBe(before + 1);
    });
  });

  it('answers a late-loading content script from the state it holds', () => {
    const h = harness();
    h.publisher.setTarget(1);
    h.publisher.setShortcut('Alt+Shift+C');
    h.publisher.applyTranscript([line('caught up')]);

    expect(h.publisher.current.lines).toHaveLength(1);
    expect(h.publisher.current.shortcut).toBe('Alt+Shift+C');
  });

  describe('the capture start time', () => {
    const status = (capturing: boolean) =>
      ({ capturing, outbound: 'off', errors: {}, backlogTurns: 0, echoEvents: 0 }) as const;
    function clocked() {
      const rendered: OverlayState[] = [];
      let now = 1_000;
      const publisher = new OverlayPublisher({
        render: (_tabId, state) => rendered.push(state),
        refreshMenuTitle: () => undefined,
        patchedFor: () => true,
        now: () => now,
      });
      publisher.setTarget(3);
      return {
        publisher,
        last: () => rendered[rendered.length - 1],
        advance: (ms: number) => {
          now += ms;
        },
      };
    }

    it('is stamped when capture starts and held while it runs', () => {
      const h = clocked();
      h.publisher.applyStatus(status(true));
      expect(h.last()?.capturingSince).toBe(1_000);

      h.advance(5_000);
      h.publisher.applyTranscript([line('later')]);
      h.publisher.publishError('relay', 'tab lost');
      expect(h.last()?.capturingSince).toBe(1_000);
      expect(h.publisher.current.capturingSince).toBe(1_000);
    });

    it('is dropped when capture stops, and re-stamped by the next start', () => {
      const h = clocked();
      h.publisher.applyStatus(status(true));
      h.publisher.publishStopped();
      expect(h.last()?.capturingSince).toBeUndefined();

      h.advance(60_000);
      h.publisher.applyStatus(status(true));
      expect(h.last()?.capturingSince).toBe(61_000);
    });

    it('stays unknown for a capture found running after a worker restart', () => {
      // The capture began before this worker did; stamping the moment the
      // answer arrives would show a timer that is wrong by the whole outage.
      const h = clocked();
      h.publisher.markCaptureUnknown();
      // A settings write in the unknown window publishes the held idle state.
      h.publisher.republish();
      h.publisher.applyStatus(status(true));
      expect(h.last()?.capturing).toBe(true);
      expect(h.last()?.capturingSince).toBeUndefined();

      // Once that capture ends, the next one is a real start again.
      h.publisher.applyStatus(status(false));
      h.advance(1_000);
      h.publisher.applyStatus(status(true));
      expect(h.last()?.capturingSince).toBe(2_000);
    });

    it('keeps the original start across a settings reopen', () => {
      // The worker reopens a running capture to hand it new settings: a stop,
      // a reset and a fresh rising edge, none of which is a new meeting.
      const h = clocked();
      h.publisher.applyStatus(status(true));
      h.advance(40 * 60_000);

      h.publisher.keepStartAcrossReopen();
      h.publisher.publishStopped();
      h.publisher.reset({ reopening: true });
      h.publisher.applyStatus(status(true));

      expect(h.last()?.capturingSince).toBe(1_000);
    });

    it("does not lend a refused reopen's start to a capture begun later", () => {
      const h = clocked();
      h.publisher.applyStatus(status(true));
      h.publisher.keepStartAcrossReopen();
      h.publisher.publishStopped();
      // The reopen was refused before it reset anything; the reader starts
      // again a minute later, which is a real start.
      h.advance(60_000);
      h.publisher.reset();
      h.publisher.applyStatus(status(true));

      expect(h.last()?.capturingSince).toBe(61_000);
    });

    it('keeps an unknown start unknown across a reopen', () => {
      const h = clocked();
      h.publisher.markCaptureUnknown();
      h.publisher.applyStatus(status(true));
      h.publisher.keepStartAcrossReopen();
      h.publisher.publishStopped();
      h.publisher.reset({ reopening: true });
      h.publisher.applyStatus(status(true));

      expect(h.last()?.capturing).toBe(true);
      expect(h.last()?.capturingSince).toBeUndefined();
    });

    it('carries nothing when nothing was capturing', () => {
      const h = clocked();
      h.publisher.keepStartAcrossReopen();
      h.advance(5_000);
      h.publisher.reset({ reopening: true });
      h.publisher.applyStatus(status(true));

      expect(h.last()?.capturingSince).toBe(6_000);
    });

    it('starts known again when the restart found nothing running', () => {
      const h = clocked();
      h.publisher.markCaptureUnknown();
      h.publisher.clearCaptureUnknown();
      h.publisher.applyStatus(status(true));
      expect(h.last()?.capturingSince).toBe(1_000);
    });
  });
});

describe('the language-mismatch hint', () => {
  const EN_VI = { source: 'en', target: 'vi' } as const;
  const hint = { detected: 'vi', languagePair: EN_VI } as const;
  const capturing = {
    capturing: true,
    outbound: 'off',
    errors: {},
    backlogTurns: 0,
    echoEvents: 0,
  } as const;
  const running = () => {
    const h = harness();
    h.publisher.setTarget(7);
    h.publisher.applyStatus(capturing);
    return h;
  };

  it('is shown for the pair the capture runs on, and goes when it stops', () => {
    const h = running();
    h.publisher.offerMismatch(hint, EN_VI);
    expect(h.last()?.languageMismatch).toEqual(hint);
    expect(h.publisher.current.languageMismatch).toEqual(hint);

    h.publisher.publishStopped();
    expect(h.last()?.languageMismatch).toBeUndefined();
  });

  it('ignores a hint about a pair the capture has already left', () => {
    const h = running();
    const before = h.rendered.length;
    h.publisher.offerMismatch(hint, { source: 'vi', target: 'en' });
    expect(h.rendered).toHaveLength(before);
    expect(h.publisher.current.languageMismatch).toBeUndefined();
  });

  it('ignores a repeat for the pair on screen, as a reconnect sends it', () => {
    const h = running();
    h.publisher.offerMismatch(hint, EN_VI);
    const before = h.rendered.length;
    h.publisher.offerMismatch({ ...hint }, EN_VI);
    expect(h.rendered).toHaveLength(before);
  });

  it('stays away once dismissed, through a reopen of the same call', () => {
    const h = running();
    h.publisher.offerMismatch(hint, EN_VI);
    h.publisher.dismissMismatch();
    expect(h.last()?.languageMismatch).toBeUndefined();

    // The outbound switch reopens the capture, and the server says it again.
    h.publisher.reset({ reopening: true });
    h.publisher.applyStatus(capturing);
    h.publisher.offerMismatch(hint, EN_VI);
    expect(h.publisher.current.languageMismatch).toBeUndefined();
  });

  it('is offered again in a new capture', () => {
    const h = running();
    h.publisher.offerMismatch(hint, EN_VI);
    h.publisher.dismissMismatch();
    h.publisher.reset();
    h.publisher.applyStatus(capturing);
    h.publisher.offerMismatch(hint, EN_VI);
    expect(h.publisher.current.languageMismatch).toEqual(hint);
  });

  it('is not shown while nothing is capturing', () => {
    const h = harness();
    h.publisher.offerMismatch(hint, EN_VI);
    expect(h.publisher.current.languageMismatch).toBeUndefined();
  });
});

describe('the microphone grant', () => {
  it('rides on every push and on the answer to a query', () => {
    const h = harness();
    h.publisher.setTarget(7);
    h.publisher.setMicrophone('prompt');
    expect(h.publisher.current.microphone).toBe('prompt');
    h.publisher.republish();
    expect(h.last()?.microphone).toBe('prompt');
    h.publisher.setMicrophone(undefined);
    h.publisher.republish();
    expect(h.last()).not.toHaveProperty('microphone');
  });
});
