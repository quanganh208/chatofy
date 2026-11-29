// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Overlay } from '../entrypoints/content/overlay';
import { formatElapsed } from './overlay-elapsed';
import { isNearBottom } from './overlay-scroll';
import type { OverlayState, TranscriptLine } from './messages';

/**
 * The transcript's rendering rules, on the built DOM: a side on every turn, the
 * translation above its source, provisional lines marked, and model output kept
 * as text however much it looks like markup. Plus the recording indicator's
 * timer, which shows only when the start is known.
 */

vi.stubGlobal('chrome', { runtime: { sendMessage: vi.fn(() => Promise.resolve()) } });

function mount(): { overlay: Overlay; root: ShadowRoot } {
  const spy = vi.spyOn(Element.prototype, 'attachShadow');
  const overlay = new Overlay();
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
  vi.useRealTimers();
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

describe('isNearBottom', () => {
  it('reads within the tolerance as the bottom', () => {
    expect(isNearBottom(800, 200, 1000)).toBe(true);
    expect(isNearBottom(790.4, 200, 1000)).toBe(true);
    expect(isNearBottom(700, 200, 1000)).toBe(false);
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
