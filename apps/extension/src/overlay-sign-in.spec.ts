// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { destroyTrackedOverlays, trackOverlay } from './overlay-test-support';
import { Overlay } from '../entrypoints/content/overlay';
import { t } from './i18n';
import type { OverlayState } from './messages';
import {
  isOverlaySender,
  offersSignIn,
  rebroadcastOverlays,
  refuseSignedOutStart,
} from './overlay-sign-in';

const sendMessage = vi.fn((_message: unknown) => Promise.resolve());
vi.stubGlobal('chrome', { runtime: { sendMessage } });

function mount(): { overlay: Overlay; root: ShadowRoot } {
  // The root is closed; spying on the call that creates it is the one way in.
  const spy = vi.spyOn(Element.prototype, 'attachShadow');
  const overlay = trackOverlay(new Overlay());
  const root = spy.mock.results[0]?.value as ShadowRoot | undefined;
  spy.mockRestore();
  if (!root) throw new Error('the overlay attached no shadow root');
  return { overlay, root };
}

const idle: OverlayState = { capturing: false, lines: [], outbound: 'off', errors: {} };
const shown = (root: ShadowRoot, selector: string) =>
  root.querySelector<HTMLElement>(selector)?.hidden === false;

beforeEach(() => {
  sendMessage.mockClear();
});

afterEach(() => {
  destroyTrackedOverlays();
  document.body.replaceChildren();
});

describe('offersSignIn', () => {
  it('offers sign-in only when known to be signed out and not capturing', () => {
    expect(offersSignIn({ capturing: false, signedIn: false })).toBe(true);
    expect(offersSignIn({ capturing: false, signedIn: true })).toBe(false);
    // Not known yet: the old Start, whose failure already says "sign in".
    expect(offersSignIn({ capturing: false })).toBe(false);
    // A running capture keeps its Stop, whatever happened to the session.
    expect(offersSignIn({ capturing: true, signedIn: false })).toBe(false);
  });
});

describe('overlay, signed out', () => {
  const notice = (root: ShadowRoot) => root.querySelector('.strip .notice');

  it('replaces Start, the settings and the shortcut hint with a sign-in notice', () => {
    const { overlay, root } = mount();

    overlay.render({ ...idle, signedIn: false, shortcut: 'Alt+Shift+C' });

    // Literal English, not `t(key)`: against a stale dictionary build `t` hands
    // back the key itself, and comparing key with key would pass.
    expect(shown(root, '.strip')).toBe(true);
    expect(notice(root)?.querySelector('.notice-text')?.textContent).toBe(
      'Sign in to translate this call',
    );
    expect(notice(root)?.querySelector('.notice-action')?.textContent).toBe('Sign in on the web');
    // The footer — Start, quick settings, the outbound switch, the hint — and
    // the directions row are for a capture that cannot start yet.
    expect(shown(root, '.controls')).toBe(false);
    expect(shown(root, '.directions')).toBe(false);
  });

  it('asks the worker to open the web sign-in rather than to toggle', () => {
    const { overlay, root } = mount();
    overlay.render({ ...idle, signedIn: false });

    root.querySelector<HTMLButtonElement>('.notice-action')?.click();

    expect(sendMessage).toHaveBeenCalledWith({ to: 'worker', type: 'signIn' });
    expect(sendMessage).not.toHaveBeenCalledWith({ to: 'worker', type: 'toggle' });
  });

  it('flips back to Start, with its settings, once signed in', () => {
    const { overlay, root } = mount();
    overlay.render({ ...idle, signedIn: false });

    overlay.render({ ...idle, signedIn: true });

    expect(root.querySelector('.toggle')?.textContent).toBe(t('extension.capture.start'));
    expect(shown(root, '.strip')).toBe(false);
    expect(shown(root, '.controls')).toBe(true);
    expect(root.querySelectorAll('.controls .menu-button')).toHaveLength(1);
    expect(shown(root, '.hint')).toBe(true);
    root.querySelector<HTMLButtonElement>('.toggle')?.click();
    expect(sendMessage).toHaveBeenCalledWith({ to: 'worker', type: 'toggle' });
  });

  it('keeps the recording indicator and Stop on a capture that is still running', () => {
    const { overlay, root } = mount();

    overlay.render({ ...idle, capturing: true, signedIn: false });

    expect(shown(root, '.indicator')).toBe(true);
    expect(shown(root, '.controls')).toBe(true);
    expect(root.querySelector('.toggle')?.textContent).toBe(t('extension.capture.stop'));
    expect(root.querySelector('.notice-action')).toBeNull();
    root.querySelector<HTMLButtonElement>('.toggle')?.click();
    expect(sendMessage).toHaveBeenCalledWith({ to: 'worker', type: 'toggle' });
  });

  it('shows one sign-in message, not the prompt and a "sign in first" error', () => {
    const { overlay, root } = mount();
    const signInFirst = t('extension.error.signInFirst');
    expect(signInFirst).toBe('Sign in to Chatofy first');

    overlay.render({ ...idle, signedIn: false, errors: { capture: signInFirst } });
    expect(root.querySelectorAll('.strip .notice')).toHaveLength(1);
    expect(root.querySelector('.notice.error')).toBeNull();

    // Any other capture failure is still said.
    overlay.render({ ...idle, signedIn: false, errors: { capture: 'Tab gone' } });
    expect(root.querySelector('.notice.error .notice-text')?.textContent).toBe('Tab gone');
  });

  it('opens the panel when the worker asks it to', () => {
    const { overlay, root } = mount();
    overlay.render({ ...idle, signedIn: false });
    expect(shown(root, '.panel')).toBe(false);

    overlay.render({ ...idle, signedIn: false, expand: true });

    expect(shown(root, '.panel')).toBe(true);
  });
});

describe('isOverlaySender', () => {
  const ID = 'enpjmmejnkgfekgcbohgjcbbhckngham';
  const overlay = {
    id: ID,
    tab: { id: 7 },
    frameId: 0,
    url: 'https://meet.google.com/abc-defg-hij',
  };

  it("accepts this extension's top-frame content script on a meeting page", () => {
    expect(isOverlaySender(overlay, ID)).toBe(true);
    expect(isOverlaySender({ ...overlay, url: 'https://us02web.zoom.us/wc/123/join' }, ID)).toBe(
      true,
    );
  });

  it('refuses every other sender', () => {
    // Another extension.
    expect(isOverlaySender({ ...overlay, id: 'someone-else' }, ID)).toBe(false);
    // The popup or the offscreen document: no tab.
    expect(isOverlaySender({ id: ID, url: `chrome-extension://${ID}/popup.html` }, ID)).toBe(false);
    // A frame inside the meeting page.
    expect(isOverlaySender({ ...overlay, frameId: 3 }, ID)).toBe(false);
    expect(isOverlaySender({ ...overlay, frameId: undefined }, ID)).toBe(false);
    // A page that is not a meeting.
    expect(isOverlaySender({ ...overlay, url: 'https://example.com/' }, ID)).toBe(false);
    expect(isOverlaySender({ ...overlay, url: undefined }, ID)).toBe(false);
  });
});

describe('rebroadcastOverlays', () => {
  const idleState: OverlayState = { ...idle, signedIn: true };

  function harness(capturedTabId: number | null, tabs: Promise<number[]>) {
    const republish = vi.fn();
    const render = vi.fn<(tabId: number, state: OverlayState) => void>();
    const run = rebroadcastOverlays({
      meetingTabIds: () => tabs,
      capturedTabId,
      republish,
      render,
      idleState: () => idleState,
    });
    return { run, republish, render };
  }

  it('republishes the captured tab and renders the idle state everywhere else', async () => {
    const h = harness(2, Promise.resolve([1, 2, 3]));
    await h.run;

    expect(h.republish).toHaveBeenCalledTimes(1);
    expect(h.render.mock.calls).toEqual([
      [1, idleState],
      [3, idleState],
    ]);
  });

  it('renders every meeting tab idle when nothing is captured', async () => {
    const h = harness(null, Promise.resolve([4, 5]));
    await h.run;

    expect(h.republish).not.toHaveBeenCalled();
    expect(h.render.mock.calls.map(([tabId]) => tabId)).toEqual([4, 5]);
  });

  it('still republishes the captured tab when the tab lookup fails', async () => {
    const h = harness(2, Promise.reject(new Error('no tabs')));
    await h.run;

    expect(h.republish).toHaveBeenCalledTimes(1);
    expect(h.render).not.toHaveBeenCalled();
  });
});

describe('refuseSignedOutStart', () => {
  const idleState: OverlayState = { ...idle, signedIn: false };

  function harness(capturedTabId: number | null) {
    const republish = vi.fn<(once: Pick<OverlayState, 'expand'>) => void>();
    const render = vi.fn<(tabId: number, state: OverlayState) => void>();
    return {
      republish,
      render,
      deps: { capturedTabId, republish, render, idleState: () => idleState },
    };
  }

  it('opens the asking tab on its sign-in prompt', () => {
    const h = harness(null);

    refuseSignedOutStart(4, h.deps);

    expect(h.render).toHaveBeenCalledWith(4, { ...idleState, expand: true });
    expect(h.republish).not.toHaveBeenCalled();
  });

  it('goes through the publisher on the captured tab, never around it', () => {
    // Its transcript, or a capture whose state is not known yet, is the
    // publisher's to render; an idle push straight to the tab would wipe it.
    const h = harness(4);

    refuseSignedOutStart(4, h.deps);

    expect(h.republish).toHaveBeenCalledWith({ expand: true });
    expect(h.render).not.toHaveBeenCalled();
  });
});
