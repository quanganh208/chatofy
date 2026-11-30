// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { destroyTrackedOverlays, trackOverlay } from './overlay-test-support';
import { Overlay } from '../entrypoints/content/overlay';
import { formatElapsed } from './overlay-elapsed';
import { isNearBottom, isNearTop } from './overlay-scroll';
import type { OverlayDisplay } from './overlay-display';
import type { OverlayState, TranscriptLine } from './messages';

/**
 * The transcript's rendering rules, on the built DOM: a side on every turn, the
 * translation above its source, provisional lines marked, and model output kept
 * as text however much it looks like markup. Plus the recording indicator's
 * timer, which shows only when the start is known.
 */

type Listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => void;
const stored = new Map<string, unknown>();
const listeners = new Set<Listener>();
vi.stubGlobal('chrome', {
  runtime: { sendMessage: vi.fn(() => Promise.resolve()) },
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

const DISPLAY_KEY = 'chatofy.overlayDisplay';
/** Another context writing the display settings, as Settings does. */
function writeDisplay(display: Partial<OverlayDisplay>) {
  stored.set(DISPLAY_KEY, display);
  for (const listener of listeners) listener({ [DISPLAY_KEY]: { newValue: display } }, 'local');
}

function mount(): { overlay: Overlay; root: ShadowRoot } {
  const spy = vi.spyOn(Element.prototype, 'attachShadow');
  const overlay = trackOverlay(new Overlay());
  const root = spy.mock.results[0]?.value as ShadowRoot | undefined;
  spy.mockRestore();
  if (!root) throw new Error('the overlay attached no shadow root');
  return { overlay, root };
}

const live: OverlayState = { capturing: true, lines: [], outbound: 'off', errors: {} };
const turn = (patch: Partial<TranscriptLine>): TranscriptLine => ({
  sessionId: 's1',
  sourceText: 'source',
  targetText: 'target',
  final: true,
  origin: 'them',
  at: 0,
  ...patch,
});

afterEach(() => {
  stored.clear();
  listeners.clear();
  vi.useRealTimers();
  destroyTrackedOverlays();
  document.body.replaceChildren();
});

describe('overlay transcript', () => {
  it('labels every turn with its side', () => {
    const { overlay, root } = mount();
    overlay.render({
      ...live,
      lines: [turn({ origin: 'them' }), turn({ origin: 'me', targetText: 'mine' })],
    });
    const items = [...root.querySelectorAll('.lines .line')];
    expect(items.map((item) => item.querySelector('.who')?.textContent)).toEqual(['Them', 'You']);
    expect(items[1]?.classList.contains('mine')).toBe(true);
    expect(items[0]?.classList.contains('mine')).toBe(false);
  });

  it('puts the translation first and the heard source under it', () => {
    const { overlay, root } = mount();
    overlay.render({ ...live, lines: [turn({ sourceText: 'Xin chào', targetText: 'Hello' })] });
    const parts = [...(root.querySelector('.line')?.children ?? [])].map((el) => el.className);
    expect(parts).toEqual(['who', 'target', 'source']);
    expect(root.querySelector('.target')?.textContent).toBe('Hello');
    expect(root.querySelector('.source')?.textContent).toBe('Xin chào');
  });

  it('marks provisional lines and holds an empty translation with an ellipsis', () => {
    const { overlay, root } = mount();
    overlay.render({ ...live, lines: [turn({ final: false, targetText: '' })] });
    expect(root.querySelector('.line')?.classList.contains('live')).toBe(true);
    expect(root.querySelector('.target')?.textContent).toBe('…');
  });

  it('keeps model output that looks like markup as text', () => {
    const { overlay, root } = mount();
    const hostile = '<img src=x onerror="alert(1)"><b>bold</b>';
    overlay.render({ ...live, lines: [turn({ targetText: hostile, sourceText: hostile })] });
    const target = root.querySelector('.target');
    expect(target?.textContent).toBe(hostile);
    expect(target?.children).toHaveLength(0);
    expect(root.querySelector('.lines img')).toBeNull();
  });

  it('re-pins to the newest line when the panel comes back from the pill', () => {
    const { overlay, root } = mount();
    overlay.render({ ...live, lines: [turn({})] });
    const list = root.querySelector<HTMLElement>('.lines')!;
    // happy-dom has no box model: a list taller than its viewport, by hand.
    let height = 200;
    Object.defineProperty(list, 'scrollHeight', { configurable: true, get: () => height });
    Object.defineProperty(list, 'clientHeight', { configurable: true, get: () => 100 });
    root.querySelector<HTMLButtonElement>('.collapse')!.click();
    expect(root.querySelector<HTMLElement>('.panel')?.hidden).toBe(true);

    // Lines arrive behind the pill, where a hidden list cannot scroll: a real
    // browser leaves it where it was, which is what is set here.
    height = 900;
    overlay.render({ ...live, lines: [turn({}), turn({ targetText: 'newest' })] });
    list.scrollTop = 0;
    root.querySelector<HTMLElement>('.pill')!.click();

    expect(root.querySelector<HTMLElement>('.panel')?.hidden).toBe(false);
    expect(list.scrollTop).toBe(900);
  });

  it('says whether it is listening or idle when there are no turns', () => {
    const { overlay, root } = mount();
    overlay.render(live);
    expect(root.querySelector('.empty')?.textContent).toBe('Listening…');
    overlay.render({ ...live, capturing: false });
    expect(root.querySelector('.empty')?.textContent).toBe('Not translating');
  });

  it('follows new turns only while the reader is at the bottom', () => {
    const { overlay, root } = mount();
    const list = root.querySelector<HTMLUListElement>('.lines');
    if (!list) throw new Error('no transcript');
    // happy-dom has no layout, so the box the browser would measure is given.
    Object.defineProperty(list, 'scrollHeight', { configurable: true, get: () => 1000 });
    Object.defineProperty(list, 'clientHeight', { configurable: true, get: () => 200 });

    overlay.render({ ...live, lines: [turn({})] });
    expect(list.scrollTop).toBe(1000);

    // The reader scrolls up to reread: the next turn leaves them there.
    list.scrollTop = 300;
    list.dispatchEvent(new Event('scroll'));
    overlay.render({ ...live, lines: [turn({}), turn({ targetText: 'new' })] });
    expect(list.scrollTop).toBe(300);

    // Back at the bottom, following resumes.
    list.scrollTop = 800;
    list.dispatchEvent(new Event('scroll'));
    overlay.render({ ...live, lines: [turn({}), turn({}), turn({})] });
    expect(list.scrollTop).toBe(1000);
  });
});

describe('the default display', () => {
  /**
   * Taken before the display settings existed: with nothing stored the overlay
   * must draw the transcript exactly as it did, so an install that never opens
   * Settings sees no change.
   */
  it('renders the transcript it always did', () => {
    const { overlay, root } = mount();
    overlay.render({
      ...live,
      lines: [
        turn({ origin: 'them', sourceText: 'Xin chào', targetText: 'Hello', at: 1 }),
        turn({ origin: 'me', sourceText: 'Good morning', targetText: 'Chào buổi sáng', at: 2 }),
        turn({ origin: 'them', final: false, sourceText: 'Hôm nay', targetText: '', at: 3 }),
      ],
    });
    expect(root.querySelector('.lines')?.outerHTML).toMatchInlineSnapshot(
      `"<ul class="lines" tabindex="0"><li class="line"><span class="who">Them</span><span class="target">Hello</span><span class="source">Xin chào</span></li><li class="line mine"><span class="who">You</span><span class="target">Chào buổi sáng</span><span class="source">Good morning</span></li><li class="line live"><span class="who">Them</span><span class="target">…</span><span class="source">Hôm nay</span></li></ul>"`,
    );
  });
});

describe('the display settings', () => {
  const lines = [
    turn({
      origin: 'them',
      sourceText: 'Xin chào',
      targetText: 'Hello',
      at: Date.UTC(2026, 0, 1, 9, 5),
    }),
    turn({ origin: 'me', sourceText: 'Hi', targetText: 'Chào', at: Date.UTC(2026, 0, 1, 9, 6) }),
  ];

  it('drops the heard source when only the translation is wanted', () => {
    const { overlay, root } = mount();
    writeDisplay({ translationOnly: true });
    overlay.render({ ...live, lines });
    const parts = [...(root.querySelector('.line')?.children ?? [])].map((el) => el.className);
    expect(parts).toEqual(['who', 'target']);
    expect(root.querySelector('.source')).toBeNull();
  });

  it('prints a turn said in the target once, as its line, with or without the source', () => {
    const same = turn({ sourceText: 'chào cả nhà', targetText: 'chào cả nhà', inTarget: true });
    const { overlay, root } = mount();
    overlay.render({ ...live, lines: [same] });
    expect(root.querySelector('.target')?.textContent).toBe('chào cả nhà');
    expect(root.querySelector('.source')).toBeNull();

    writeDisplay({ translationOnly: true });
    overlay.render({ ...live, lines: [same] });
    expect(root.querySelector('.target')?.textContent).toBe('chào cả nhà');
  });

  /** The label goes; the side does not, because the rule's colour still marks it. */
  it('drops the side label but keeps the side', () => {
    const { overlay, root } = mount();
    writeDisplay({ speakerLabels: false });
    overlay.render({ ...live, lines });
    expect(root.querySelector('.who')).toBeNull();
    const items = [...root.querySelectorAll('.line')];
    expect(items.map((item) => item.classList.contains('mine'))).toEqual([false, true]);
  });

  it('puts the time a turn began before it', () => {
    const { overlay, root } = mount();
    writeDisplay({ timestamps: true });
    overlay.render({ ...live, lines });
    const first = root.querySelector('.line');
    expect(first?.classList.contains('timed')).toBe(true);
    expect([...(first?.children ?? [])].map((el) => el.className)).toEqual([
      'at',
      'who',
      'target',
      'source',
    ]);
    const time = first?.querySelector('time');
    expect(time?.dateTime).toBe('2026-01-01T09:05:00.000Z');
    const expected = new Intl.DateTimeFormat('en', { hour: '2-digit', minute: '2-digit' }).format(
      new Date(lines[0]!.at),
    );
    expect(time?.textContent).toBe(expected);
  });

  it('puts the newest line first and follows at the top', () => {
    const { overlay, root } = mount();
    writeDisplay({ order: 'newestTop' });
    const list = root.querySelector<HTMLUListElement>('.lines')!;
    // happy-dom has no layout: the height is the line count at 100 px a line.
    Object.defineProperty(list, 'scrollHeight', {
      configurable: true,
      get: () => list.children.length * 100,
    });
    Object.defineProperty(list, 'clientHeight', { configurable: true, get: () => 200 });

    overlay.render({ ...live, lines });
    expect([...root.querySelectorAll('.target')].map((el) => el.textContent)).toEqual([
      'Chào',
      'Hello',
    ]);
    expect(list.scrollTop).toBe(0);

    // Scrolled down to reread: the next turn lands above, and the reader's line
    // is kept in view by moving down with it.
    list.scrollTop = 40;
    list.dispatchEvent(new Event('scroll'));
    overlay.render({ ...live, lines: [...lines, turn({ targetText: 'newest' })] });
    expect(list.scrollTop).toBe(140);
    expect(root.querySelector('.target')?.textContent).toBe('newest');

    // Back at the top, following resumes.
    list.scrollTop = 10;
    list.dispatchEvent(new Event('scroll'));
    overlay.render({ ...live, lines: [...lines, turn({}), turn({})] });
    expect(list.scrollTop).toBe(0);
  });

  it('sets the text size and the panel opacity, live', () => {
    const { overlay, root } = mount();
    overlay.render({ ...live, lines });
    const container = root.querySelector<HTMLElement>('.root')!;
    const panel = root.querySelector<HTMLElement>('.panel')!;
    expect(container.classList.contains('text-md')).toBe(true);
    expect(panel.style.background).toBe('rgba(12, 10, 9, 0.94)');

    writeDisplay({ textSize: 'xl', backgroundOpacity: 0.86 });
    expect(container.classList.contains('text-xl')).toBe(true);
    expect(container.classList.contains('text-md')).toBe(false);
    expect(panel.style.background).toBe('rgba(12, 10, 9, 0.86)');
  });

  /** A value written by hand below the floor is drawn at the floor, never under it. */
  it('never draws the panel below the contrast floor', () => {
    const { overlay, root } = mount();
    overlay.render({ ...live, lines });
    writeDisplay({ backgroundOpacity: 0.2 });
    expect(root.querySelector<HTMLElement>('.panel')!.style.background).toBe(
      'rgba(12, 10, 9, 0.82)',
    );
  });

  it('reads what was stored before the overlay mounted', async () => {
    stored.set(DISPLAY_KEY, { translationOnly: true, textSize: 'lg' });
    const { overlay, root } = mount();
    overlay.render({ ...live, lines });
    await vi.waitFor(() => expect(root.querySelector('.source')).toBeNull());
    expect(root.querySelector('.root')?.classList.contains('text-lg')).toBe(true);
  });

  it('stops following once taken off the page', () => {
    const { overlay } = mount();
    // The display, and the room's memory — followed on any page, since the
    // page can move into a room without a reload.
    expect(listeners.size).toBe(2);
    overlay.destroy();
    expect(listeners.size).toBe(0);
  });
});

describe('isNearBottom', () => {
  it('reads within the tolerance as the bottom', () => {
    expect(isNearBottom(800, 200, 1000)).toBe(true);
    expect(isNearBottom(790.4, 200, 1000)).toBe(true);
    expect(isNearBottom(700, 200, 1000)).toBe(false);
  });
});

describe('isNearTop', () => {
  it('reads within the tolerance as the top', () => {
    expect(isNearTop(0)).toBe(true);
    expect(isNearTop(23.6)).toBe(true);
    expect(isNearTop(100)).toBe(false);
  });
});

describe('the recording indicator timer', () => {
  it('formats minutes and seconds, then hours', () => {
    expect(formatElapsed(0)).toBe('00:00');
    expect(formatElapsed(65_400)).toBe('01:05');
    expect(formatElapsed(3_600_000 + 61_000)).toBe('1:01:01');
    expect(formatElapsed(-5_000)).toBe('00:00');
  });

  it('counts up from the capture start the worker reported', () => {
    vi.useFakeTimers();
    vi.setSystemTime(100_000);
    const { overlay, root } = mount();
    overlay.render({ ...live, capturingSince: 100_000 - 724_000 });
    const indicator = root.querySelector<HTMLElement>('.indicator');
    expect(indicator?.hidden).toBe(false);
    expect(indicator?.textContent).toBe('Recording · 12:04');
    vi.advanceTimersByTime(2_000);
    expect(indicator?.textContent).toBe('Recording · 12:06');
    overlay.destroy();
  });

  it('shows the indicator without a timer when the start is not known', () => {
    const { overlay, root } = mount();
    overlay.render(live);
    expect(root.querySelector('.indicator')?.textContent).toBe('Recording');
  });

  it('carries the same time on the red pill once collapsed', () => {
    vi.useFakeTimers();
    vi.setSystemTime(10_000);
    const { overlay, root } = mount();
    overlay.render({ ...live, capturingSince: 5_000 });
    root.querySelector<HTMLButtonElement>('.collapse')?.click();
    const pill = root.querySelector<HTMLElement>('.pill');
    expect(pill?.hidden).toBe(false);
    expect(pill?.classList.contains('live')).toBe(true);
    expect(pill?.querySelector('.pill-time')?.textContent).toBe('Recording · 00:05');
    expect(pill?.querySelector<HTMLElement>('.pill-open')?.hidden).toBe(false);
    overlay.destroy();
  });
});

describe('the expand message', () => {
  it('opens the collapsed panel without a render', () => {
    const { overlay, root } = mount();
    expect(root.querySelector<HTMLElement>('.panel')?.hidden).toBe(true);
    overlay.expand();
    expect(root.querySelector<HTMLElement>('.panel')?.hidden).toBe(false);
    expect(root.querySelector<HTMLElement>('.pill')?.hidden).toBe(true);
  });
});
