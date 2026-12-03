// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { destroyTrackedOverlays, trackOverlay } from './overlay-test-support';
import { Overlay } from '../entrypoints/content/overlay';
import {
  DEFAULT_FRAME,
  FRAME_LIMITS,
  OVERLAY_FRAMES_KEY,
  type OverlayFrame,
} from './overlay-position';

/**
 * The panel's frame on the built overlay: drawn from what is stored for this
 * host, clamped to the viewport, and moved by the keyboard as well as by a
 * pointer. Pointer drags need a layout engine, so those are driven in a real
 * browser by the e2e run; the arrow-key path shares every line after the input.
 */

const data: Record<string, unknown> = {};
const local = {
  get: vi.fn((key: string) => Promise.resolve(key in data ? { [key]: data[key] } : {})),
  set: vi.fn((items: Record<string, unknown>) => {
    Object.assign(data, items);
    return Promise.resolve();
  }),
};
vi.stubGlobal('chrome', {
  runtime: { sendMessage: vi.fn(() => Promise.resolve()) },
  storage: { local },
});

function mount(): { overlay: Overlay; root: ShadowRoot } {
  const spy = vi.spyOn(Element.prototype, 'attachShadow');
  const overlay = trackOverlay(new Overlay());
  const root = spy.mock.results[0]?.value as ShadowRoot | undefined;
  spy.mockRestore();
  if (!root) throw new Error('the overlay attached no shadow root');
  overlay.render({ capturing: false, lines: [], outbound: 'off', errors: {}, expand: true });
  return { overlay, root };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const host = window.location.host;
const stored = () => (data[OVERLAY_FRAMES_KEY] as Record<string, OverlayFrame> | undefined)?.[host];

afterEach(() => {
  vi.useRealTimers();
  for (const key of Object.keys(data)) delete data[key];
  local.set.mockClear();
  destroyTrackedOverlays();
  document.body.replaceChildren();
});

describe('overlay panel frame', () => {
  it('opens bottom-right by default', async () => {
    const { root } = mount();
    await settle();
    const container = root.querySelector<HTMLElement>('.root');
    expect(container?.style.right).toBe(`${DEFAULT_FRAME.x}px`);
    expect(container?.style.bottom).toBe(`${DEFAULT_FRAME.y}px`);
    expect(root.querySelector<HTMLElement>('.panel')?.style.width).toBe(`${DEFAULT_FRAME.width}px`);
  });

  it('draws the frame saved for this host, clamped back on screen', async () => {
    data[OVERLAY_FRAMES_KEY] = {
      [host]: { horizontal: 'left', vertical: 'top', x: 99_999, y: 40, width: 420, height: 380 },
    };
    const { root } = mount();
    await settle();
    const container = root.querySelector<HTMLElement>('.root');
    const panel = root.querySelector<HTMLElement>('.panel');
    expect(container?.classList.contains('anchor-left')).toBe(true);
    expect(container?.style.left).toBe(`${window.innerWidth - FRAME_LIMITS.margin - 420}px`);
    expect(container?.style.top).toBe('40px');
    expect(panel?.style.width).toBe('420px');
    expect(panel?.style.height).toBe('380px');
  });

  it('moves by arrow keys on the grip and remembers where it was left', async () => {
    vi.useFakeTimers();
    const { root } = mount();
    await vi.advanceTimersByTimeAsync(0);
    const grip = root.querySelector<HTMLButtonElement>('.grip');
    expect(grip?.getAttribute('aria-label')).toBe('Move the Chatofy panel. Use the arrow keys.');
    for (const key of ['ArrowLeft', 'ArrowLeft', 'ArrowUp']) {
      grip?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    }
    // Saved once the keys go quiet, not on every press.
    expect(local.set).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(local.set).toHaveBeenCalledTimes(1);
    expect(stored()).toMatchObject({
      horizontal: 'right',
      x: DEFAULT_FRAME.x + FRAME_LIMITS.keyStep * 2,
      width: DEFAULT_FRAME.width,
      height: null,
    });
  });

  it('resizes by arrow keys on the corner opposite the anchor', async () => {
    vi.useFakeTimers();
    const { root } = mount();
    await vi.advanceTimersByTimeAsync(0);
    // Parked bottom-right, the handle is on the top-left corner, and the arrow
    // moves the handle: left grows the panel leftward.
    expect(root.querySelector<HTMLElement>('.panel')?.dataset.resizeFrom).toBe('top-left');
    const corner = root.querySelector<HTMLButtonElement>('.resize');
    corner?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowLeft', shiftKey: true, bubbles: true }),
    );
    await vi.advanceTimersByTimeAsync(1_000);
    expect(stored()).toMatchObject({
      horizontal: 'right',
      x: DEFAULT_FRAME.x,
      width: DEFAULT_FRAME.width + FRAME_LIMITS.keyStep * 4,
    });
    expect(stored()?.height).not.toBeNull();
  });

  it('keeps an arrow-key move made before the stored frame arrives', async () => {
    data[OVERLAY_FRAMES_KEY] = {
      [host]: { horizontal: 'left', vertical: 'top', x: 40, y: 40, width: 420, height: 380 },
    };
    let answer: (value: Record<string, unknown>) => void = () => undefined;
    local.get.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    );
    const { root } = mount();
    const grip = root.querySelector<HTMLButtonElement>('.grip');
    grip?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }),
    );

    answer({ [OVERLAY_FRAMES_KEY]: data[OVERLAY_FRAMES_KEY] });
    await settle();

    const container = root.querySelector<HTMLElement>('.root');
    expect(container?.classList.contains('anchor-left')).toBe(false);
    expect(container?.style.right).toBe(`${DEFAULT_FRAME.x + FRAME_LIMITS.keyStep}px`);
  });

  it('keeps working without storage', () => {
    vi.stubGlobal('chrome', { runtime: { sendMessage: vi.fn(() => Promise.resolve()) } });
    expect(() => mount()).not.toThrow();
    vi.stubGlobal('chrome', {
      runtime: { sendMessage: vi.fn(() => Promise.resolve()) },
      storage: { local },
    });
  });
});
