// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { destroyTrackedOverlays, trackOverlay } from './overlay-test-support';
import { AUTO_DETECT } from '@chatofy/types';
import { Overlay } from '../entrypoints/content/overlay';
import type { OverlayState, TranscriptLine } from './messages';
import { ROOM_MEMORY_KEY } from './room-language-memory';

/**
 * The in-call panel says the call by who speaks what: both directions on one
 * row, each line labelled with its speaker and language, the reader's own leg
 * as a switch with the microphone's state beside it, and the server's hint that
 * the other side speaks something else — offered, never acted on.
 *
 * Literal English throughout rather than `t(key)`: against a stale dictionary
 * build `t` hands back the key, and comparing a key with itself would pass.
 */

type Listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => void;
const stored = new Map<string, unknown>();
const listeners = new Set<Listener>();
const sendMessage = vi.fn((_message: unknown) => Promise.resolve());
vi.stubGlobal('chrome', {
  runtime: { sendMessage },
  storage: {
    local: {
      get: (key: string) => Promise.resolve(stored.has(key) ? { [key]: stored.get(key) } : {}),
      set: () => Promise.resolve(),
    },
    onChanged: {
      addListener: (listener: Listener) => listeners.add(listener),
      removeListener: (listener: Listener) => listeners.delete(listener),
    },
  },
});

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function mount(): { overlay: Overlay; root: ShadowRoot } {
  const spy = vi.spyOn(Element.prototype, 'attachShadow');
  const overlay = trackOverlay(new Overlay());
  const root = spy.mock.results[0]?.value as ShadowRoot | undefined;
  spy.mockRestore();
  if (!root) throw new Error('the overlay attached no shadow root');
  return { overlay, root };
}

const settings = (outbound: boolean): NonNullable<OverlayState['settings']> => ({
  languagePair: { source: 'en', target: 'vi' },
  voice: { speak: true, gender: 'female', speed: 1, volume: 1 },
  outbound,
});
const idle: OverlayState = {
  capturing: false,
  lines: [],
  outbound: 'off',
  errors: {},
  settings: settings(false),
};
const live: OverlayState = { ...idle, capturing: true };

const directions = (root: ShadowRoot) =>
  root.querySelector<HTMLButtonElement>('.menu-button.directions');
const notices = (root: ShadowRoot) =>
  [...root.querySelectorAll('.strip .notice')].map((row) => ({
    text: row.querySelector('.notice-text')?.textContent,
    actions: [...row.querySelectorAll<HTMLButtonElement>('.notice-action')],
  }));
/** Accent-filled controls: the strip's non-quiet actions and a Start that is not Stop. */
const accents = (root: ShadowRoot) => [
  ...root.querySelectorAll('.notice-action:not(.quiet)'),
  ...[...root.querySelectorAll('.toggle:not(.stop)')].filter(
    (el) => el.closest('.controls')?.hasAttribute('hidden') === false,
  ),
];

beforeEach(() => sendMessage.mockClear());
afterEach(() => {
  stored.clear();
  listeners.clear();
  destroyTrackedOverlays();
  document.body.replaceChildren();
});

describe('the directions row', () => {
  it('says both directions, and that the reader is not translated while their leg is off', () => {
    const { overlay, root } = mount();
    overlay.render(idle);
    expect(directions(root)?.textContent).toContain('Them: EN → VI · You: not translated');

    overlay.render({ ...idle, settings: settings(true) });
    expect(directions(root)?.textContent).toContain('Them: EN → VI · You: VI → EN');
  });

  it('sits under the title bar, ahead of the strip and the transcript', () => {
    const { overlay, root } = mount();
    overlay.render(idle);
    const panel = root.querySelector('.panel')!;
    const order = [...panel.children].map((el) => el.className.split(' ').at(-1));
    expect(order.indexOf('directions')).toBe(order.indexOf('header') + 1);
    expect(order.indexOf('directions')).toBeLessThan(order.indexOf('lines'));
  });

  it('sends a pick as the call’s pair, never as the account’s', () => {
    const { overlay, root } = mount();
    overlay.render(idle);
    directions(root)!.click();
    const swapped = [...root.querySelectorAll<HTMLElement>('#pair-list [role="option"]')].find(
      (option) => option.textContent?.includes('You speak English, they speak Vietnamese'),
    );
    swapped!.click();

    expect(sendMessage).toHaveBeenCalledWith({
      to: 'worker',
      type: 'callPair',
      languagePair: { source: 'vi', target: 'en' },
    });
    expect(sendMessage).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'settings' }));
    // Shown at once, before the worker or storage answers.
    expect(directions(root)?.textContent).toContain('Them: VI → EN');
  });

  it('shows the room’s remembered pair while nothing is captured here', async () => {
    stored.set(ROOM_MEMORY_KEY, {
      'meet:abc-defg-hij': { pair: { source: 'zh', target: 'vi' }, at: Date.now() },
    });
    // happy-dom's origin is not Meet's; the room key is read off the full URL.
    vi.spyOn(window, 'location', 'get').mockReturnValue({
      ...window.location,
      href: 'https://meet.google.com/abc-defg-hij',
      host: 'meet.google.com',
    });
    const { overlay, root } = mount();
    await flush();
    overlay.render(idle);
    expect(directions(root)?.textContent).toContain('Them: ZH → VI');

    // A capture shows the pair it actually runs on.
    overlay.render(live);
    expect(directions(root)?.textContent).toContain('Them: EN → VI');
    vi.restoreAllMocks();
  });

  it('follows the page into a call it reached without a reload', async () => {
    stored.set(ROOM_MEMORY_KEY, {
      'meet:abc-defg-hij': { pair: { source: 'zh', target: 'vi' }, at: Date.now() },
    });
    let href = 'https://meet.google.com/landing';
    const real = window.location;
    vi.spyOn(window, 'location', 'get').mockImplementation(() => ({
      ...real,
      href,
      host: 'meet.google.com',
    }));
    // Mounted on Meet's landing page: no room, so the account's pair.
    const { overlay, root } = mount();
    await flush();
    overlay.render(idle);
    expect(directions(root)?.textContent).toContain('Them: EN → VI');

    // Meet moves into the call in-page; the next look is at this room.
    href = 'https://meet.google.com/abc-defg-hij';
    window.dispatchEvent(new PopStateEvent('popstate'));
    await flush();
    expect(directions(root)?.textContent).toContain('Them: ZH → VI');

    // And back out, by a render rather than an event: the room's pair goes.
    href = 'https://meet.google.com/landing';
    overlay.render(idle);
    await flush();
    expect(directions(root)?.textContent).toContain('Them: EN → VI');
    overlay.destroy();
    vi.restoreAllMocks();
  });
});

describe('the panel after a pushState navigation', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('stops looking at the URL once destroyed', () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const { overlay } = mount();
    expect(vi.getTimerCount()).toBe(1);
    overlay.destroy();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('finds the new room within a second, with no event to announce it', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    stored.set(ROOM_MEMORY_KEY, {
      'meet:abc-defg-hij': { pair: { source: 'zh', target: 'vi' }, at: Date.now() },
    });
    let href = 'https://meet.google.com/landing';
    const real = window.location;
    vi.spyOn(window, 'location', 'get').mockImplementation(() => ({
      ...real,
      href,
      host: 'meet.google.com',
    }));
    const { overlay, root } = mount();
    await flush();
    overlay.render(idle);
    expect(directions(root)?.textContent).toContain('Them: EN → VI');

    // Meet's pushState: the URL changes and no popstate fires.
    href = 'https://meet.google.com/abc-defg-hij';
    vi.advanceTimersByTime(1000);
    await flush();
    expect(directions(root)?.textContent).toContain('Them: ZH → VI');
    overlay.destroy();
  });
});

describe('transcript labels', () => {
  const line = (patch: Partial<TranscriptLine>): TranscriptLine => ({
    sessionId: 's1',
    sourceText: 'source',
    targetText: 'target',
    final: true,
    origin: 'them',
    at: 0,
    ...patch,
  });

  it('name the speaker and the language the turn was said in, when it is known', () => {
    const { overlay, root } = mount();
    overlay.render({
      ...live,
      lines: [
        line({ sessionId: 'a', origin: 'them', language: 'en' }),
        line({ sessionId: 'b', origin: 'me', language: 'vi' }),
        line({ sessionId: 'c', origin: 'them' }),
      ],
    });
    const labels = [...root.querySelectorAll('.lines .line .who')].map((el) => el.textContent);
    expect(labels).toEqual(['Them · EN', 'You · VI', 'Them']);
  });
});

describe('the reader’s own leg', () => {
  it('is a switch sent as a settings change, and applies to a running capture', () => {
    const { overlay, root } = mount();
    overlay.render(live);
    const toggle = root.querySelector<HTMLButtonElement>('.controls .switch')!;
    expect(toggle.textContent).toBe('Translate what you say into the call');
    toggle.click();
    expect(sendMessage).toHaveBeenCalledWith({ to: 'worker', type: 'settings', outbound: true });
    expect(directions(root)?.textContent).toContain('You: VI → EN');
  });

  it('says when Chrome has not granted the microphone, with a quiet way to allow it', () => {
    const { overlay, root } = mount();
    overlay.render({ ...idle, settings: settings(true), microphone: 'prompt' });
    const [notice] = notices(root);
    expect(notice?.text).toBe('Chrome hasn’t allowed the microphone.');
    expect(notice?.actions.map((a) => a.textContent)).toEqual(['Allow']);
    expect(notice?.actions[0]?.classList.contains('quiet')).toBe(true);
    // Start stays the one accent.
    expect(accents(root)).toHaveLength(1);

    notice!.actions[0]!.click();
    expect(sendMessage).toHaveBeenCalledWith({ to: 'worker', type: 'allowMicrophone' });
  });

  it('says nothing about the microphone when it is granted, unknown, or the leg is off', () => {
    const { overlay, root } = mount();
    overlay.render({ ...idle, settings: settings(true), microphone: 'granted' });
    expect(notices(root)).toEqual([]);
    overlay.render({ ...idle, settings: settings(true) });
    expect(notices(root)).toEqual([]);
    overlay.render({ ...idle, settings: settings(false), microphone: 'denied' });
    expect(notices(root)).toEqual([]);
  });
});

describe('the language-mismatch hint', () => {
  const hinted: OverlayState = {
    ...live,
    languageMismatch: { detected: 'vi', languagePair: { source: 'en', target: 'vi' } },
  };

  it('says what the other side seems to speak, with Switch and Dismiss', () => {
    const { overlay, root } = mount();
    overlay.render(hinted);
    const [notice] = notices(root);
    expect(notice?.text).toBe(
      'They seem to be speaking Vietnamese too. Switch them to auto-detect?',
    );
    expect(notice?.actions.map((a) => a.textContent)).toEqual(['Switch', 'Dismiss']);
    expect(notice?.actions[0]?.getAttribute('aria-label')).toBe(
      'Switch: You speak Vietnamese, they speak Vietnamese or English',
    );
    // Stop is the recording red, so Switch is the panel's one accent.
    expect(accents(root)).toHaveLength(1);
    // Nothing is switched by the hint itself.
    expect(sendMessage).not.toHaveBeenCalled();
  });

  // The hint means their audio is in the reader's own language: they move to
  // auto-detect and the reader's side stays, rather than both sides swapping.
  it('moves the other side to auto-detect through the same path a pick takes', () => {
    const { overlay, root } = mount();
    overlay.render(hinted);
    notices(root)[0]!.actions[0]!.click();

    expect(sendMessage).toHaveBeenCalledWith({
      to: 'worker',
      type: 'callPair',
      languagePair: { source: AUTO_DETECT, target: 'vi' },
    });
    // Gone at once, and stays gone through renders still carrying it.
    expect(notices(root)).toEqual([]);
    overlay.render(hinted);
    expect(notices(root)).toEqual([]);
  });

  it('dismisses through the worker, which keeps it away for this pair', () => {
    const { overlay, root } = mount();
    overlay.render(hinted);
    notices(root)[0]!.actions[1]!.click();

    expect(sendMessage).toHaveBeenCalledWith({ to: 'worker', type: 'languageMismatch.dismiss' });
    expect(sendMessage).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'callPair' }));
    expect(notices(root)).toEqual([]);
  });

  it('is not shown once the capture has stopped', () => {
    const { overlay, root } = mount();
    overlay.render({ ...hinted, capturing: false });
    expect(notices(root)).toEqual([]);
  });
});
