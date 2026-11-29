import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FRAME,
  FRAME_LIMITS,
  MAX_REMEMBERED_HOSTS,
  OVERLAY_FRAMES_KEY,
  clampFrame,
  frameFromRect,
  loadFrame,
  movedRect,
  parseFrame,
  rectOfFrame,
  resizeCorner,
  resizedRect,
  saveFrame,
  type Corner,
  type FrameStorage,
  type OverlayFrame,
  type Rect,
  type Viewport,
} from './overlay-position';

/**
 * The panel floats over someone else's meeting, and it must never end up where
 * the reader cannot reach it — above all, never with the recording indicator
 * (title bar) or Stop (footer) off screen. Every case here is a way a frame that
 * was fine once stops being fine: saved on a bigger window, a window shrinking
 * under it, a window too short for the panel's own minimum.
 */

const { margin } = FRAME_LIMITS;
const laptop: Viewport = { width: 1440, height: 900 };

/** The box a frame draws at, for a content-sized panel `drawn` px tall. */
const boxOf = (frame: OverlayFrame, viewport: Viewport, drawn = 300): Rect =>
  rectOfFrame(clampFrame(frame, viewport), viewport, drawn);

function expectInside(rect: Rect, viewport: Viewport): void {
  expect(rect.left).toBeGreaterThanOrEqual(margin);
  expect(rect.top).toBeGreaterThanOrEqual(margin);
  expect(rect.left + rect.width).toBeLessThanOrEqual(viewport.width - margin);
  expect(rect.top + rect.height).toBeLessThanOrEqual(viewport.height - margin);
}

describe('clampFrame', () => {
  it('opens bottom-right by default, as the overlay always has', () => {
    const box = boxOf(DEFAULT_FRAME, laptop, 300);
    expect(box.left + box.width).toBe(laptop.width - DEFAULT_FRAME.x);
    expect(box.top + box.height).toBe(laptop.height - DEFAULT_FRAME.y);
  });

  it('brings a position saved on a bigger screen back on screen', () => {
    // Saved on a 2560px monitor, near its far edge, then opened on a laptop.
    const saved: OverlayFrame = {
      horizontal: 'left',
      vertical: 'top',
      x: 2200,
      y: 1300,
      width: 520,
      height: 600,
    };
    const clamped = clampFrame(saved, laptop);
    expectInside(rectOfFrame(clamped, laptop, 0), laptop);
    expect(clamped.width).toBe(520);
    expect(clamped.height).toBe(600);
  });

  it('pulls a negative or non-sensical offset back to the margin', () => {
    const clamped = clampFrame({ ...DEFAULT_FRAME, x: -400, y: -50 }, laptop);
    expect(clamped.x).toBe(margin);
    expect(clamped.y).toBe(margin);
  });

  it('keeps the panel inside a viewport that shrinks under it', () => {
    const frame: OverlayFrame = { ...DEFAULT_FRAME, height: 700, width: 600 };
    const small: Viewport = { width: 800, height: 600 };
    const clamped = clampFrame(frame, small);
    expectInside(rectOfFrame(clamped, small, 0), small);
    expect(clamped.height).toBe(small.height - margin * 2);
    // Growing the window again gives the saved size back: clamping never wrote
    // to the frame it was handed.
    expect(clampFrame(frame, laptop).height).toBe(700);
  });

  it('keeps a content-sized panel short enough for a short viewport', () => {
    // 1280×500: the brief's short window. The content-sized panel's cap is what
    // fits, and the transcript is what yields inside it.
    const short: Viewport = { width: 1280, height: 500 };
    const clamped = clampFrame({ ...DEFAULT_FRAME, y: 420 }, short);
    expect(clamped.y).toBeLessThanOrEqual(short.height - margin - FRAME_LIMITS.minHeight);
    expect(clamped.maxHeight).toBeGreaterThanOrEqual(FRAME_LIMITS.minHeight);
    expect(clamped.y + clamped.maxHeight).toBeLessThanOrEqual(short.height - margin);
  });

  it('caps a content-sized panel, so a long call does not fill the corner', () => {
    expect(clampFrame(DEFAULT_FRAME, laptop).maxHeight).toBe(FRAME_LIMITS.autoMaxHeight);
  });

  it('never draws wider or taller than a tiny viewport allows', () => {
    const tiny: Viewport = { width: 260, height: 180 };
    const clamped = clampFrame({ ...DEFAULT_FRAME, height: 500 }, tiny);
    expect(clamped.width).toBe(tiny.width - margin * 2);
    expect(clamped.height).toBe(tiny.height - margin * 2);
    expectInside(rectOfFrame(clamped, tiny, 0), tiny);
  });

  it('holds width and height inside the limits', () => {
    const big = clampFrame(
      { ...DEFAULT_FRAME, width: 5000, height: 5000 },
      {
        width: 4000,
        height: 4000,
      },
    );
    expect(big.width).toBe(FRAME_LIMITS.maxWidth);
    expect(big.height).toBe(FRAME_LIMITS.maxHeight);
    const small = clampFrame({ ...DEFAULT_FRAME, width: 10, height: 10 }, laptop);
    expect(small.width).toBe(FRAME_LIMITS.minWidth);
    expect(small.height).toBe(FRAME_LIMITS.minHeight);
  });
});

describe('frameFromRect', () => {
  it('anchors to the corner the panel was left nearest to', () => {
    const topLeft = frameFromRect({ left: 20, top: 30, width: 360, height: 400 }, laptop, null);
    expect(topLeft).toEqual({
      horizontal: 'left',
      vertical: 'top',
      x: 20,
      y: 30,
      width: 360,
      height: null,
    });
    const bottomRight = frameFromRect(
      { left: 1000, top: 450, width: 400, height: 420 },
      laptop,
      420,
    );
    expect(bottomRight).toMatchObject({ horizontal: 'right', vertical: 'bottom', x: 40, y: 30 });
  });

  it('round-trips through clampFrame to the same box', () => {
    const rect: Rect = { left: 900, top: 120, width: 420, height: 380 };
    const frame = frameFromRect(rect, laptop, rect.height);
    expect(rectOfFrame(clampFrame(frame, laptop), laptop, 0)).toEqual(rect);
  });

  it('keeps a bottom-anchored panel in its corner when the window grows', () => {
    const frame = frameFromRect({ left: 1064, top: 484, width: 360, height: 400 }, laptop, null);
    const wide: Viewport = { width: 1920, height: 1080 };
    const box = boxOf(frame, wide, 400);
    expect(wide.width - (box.left + box.width)).toBe(16);
    expect(wide.height - (box.top + box.height)).toBe(16);
  });
});

describe('movedRect and resizedRect', () => {
  const start: Rect = { left: 100, top: 100, width: 360, height: 400 };

  it('moves with the pointer and stops at the viewport edge', () => {
    expect(movedRect(start, 50, -20, laptop)).toMatchObject({ left: 150, top: 80 });
    const far = movedRect(start, 5000, 5000, laptop);
    expectInside(far, laptop);
    expect(far.left).toBe(laptop.width - margin - start.width);
    const back = movedRect(start, -5000, -5000, laptop);
    expect(back).toMatchObject({ left: margin, top: margin });
  });

  const bottomRight: Corner = { horizontal: 'right', vertical: 'bottom' };
  const topLeft: Corner = { horizontal: 'left', vertical: 'top' };

  it('resizes from the dragged corner inside the limits and the viewport', () => {
    expect(resizedRect(start, 40, 60, laptop, bottomRight)).toEqual({
      left: 100,
      top: 100,
      width: 400,
      height: 460,
    });
    expect(resizedRect(start, -1000, -1000, laptop, bottomRight)).toMatchObject({
      width: FRAME_LIMITS.minWidth,
      height: FRAME_LIMITS.minHeight,
    });
    const nearEdge: Rect = { left: 1000, top: 500, width: 360, height: 300 };
    expectInside(resizedRect(nearEdge, 1000, 1000, laptop, bottomRight), laptop);
  });

  it('keeps the opposite corner still when the top-left corner is dragged', () => {
    const grown = resizedRect(start, -40, -60, laptop, topLeft);
    expect(grown).toEqual({ left: 60, top: 40, width: 400, height: 460 });
    expect(grown.left + grown.width).toBe(start.left + start.width);
    // Dragged past the viewport, it stops at the margin.
    const far = resizedRect(start, -5000, -5000, laptop, topLeft);
    expect(far).toMatchObject({ left: margin, top: margin });
    expect(far.left + far.width).toBe(start.left + start.width);
  });

  it('puts the handle on the corner facing open space', () => {
    // The default panel is parked bottom-right, where a handle on its own
    // bottom-right corner would have one margin of room to grow into.
    expect(resizeCorner(DEFAULT_FRAME)).toEqual(topLeft);
    expect(resizeCorner({ horizontal: 'left', vertical: 'top' })).toEqual(bottomRight);
    const parked = rectOfFrame(clampFrame(DEFAULT_FRAME, laptop), laptop, 300);
    const grown = resizedRect(parked, -100, -100, laptop, resizeCorner(DEFAULT_FRAME));
    expect(grown.width).toBe(parked.width + 100);
    expect(grown.height).toBe(parked.height + 100);
  });
});

describe('frame persistence', () => {
  function memory(initial: Record<string, unknown> = {}) {
    const data: Record<string, unknown> = { ...initial };
    const storage: FrameStorage = {
      get: (key) => Promise.resolve(key in data ? { [key]: data[key] } : {}),
      set: (items) => {
        Object.assign(data, items);
        return Promise.resolve();
      },
    };
    return { data, storage };
  }
  const saved: OverlayFrame = {
    horizontal: 'left',
    vertical: 'top',
    x: 24,
    y: 24,
    width: 420,
    height: 500,
  };

  it('remembers a frame per site host', async () => {
    const { storage } = memory();
    await saveFrame(storage, 'meet.google.com', saved);
    await saveFrame(storage, 'us02web.zoom.us', DEFAULT_FRAME);
    expect(await loadFrame(storage, 'meet.google.com')).toEqual(saved);
    expect(await loadFrame(storage, 'us02web.zoom.us')).toEqual(DEFAULT_FRAME);
    expect(await loadFrame(storage, 'www.facebook.com')).toEqual(DEFAULT_FRAME);
  });

  it('falls back to the default for anything stored that is not a frame', async () => {
    const { storage } = memory({
      [OVERLAY_FRAMES_KEY]: {
        a: { ...saved, x: 'far' },
        b: { ...saved, horizontal: 'middle' },
        c: { ...saved, height: Number.NaN },
        d: null,
      },
    });
    for (const host of ['a', 'b', 'c', 'd']) {
      expect(await loadFrame(storage, host)).toEqual(DEFAULT_FRAME);
    }
    const broken = memory({ [OVERLAY_FRAMES_KEY]: 'not an object' });
    expect(await loadFrame(broken.storage, 'a')).toEqual(DEFAULT_FRAME);
  });

  it('never rejects a load, even when storage does', async () => {
    const failing: FrameStorage = {
      get: () => Promise.reject(new Error('context invalidated')),
      set: () => Promise.reject(new Error('context invalidated')),
    };
    expect(await loadFrame(failing, 'meet.google.com')).toEqual(DEFAULT_FRAME);
  });

  it('keeps a bounded number of hosts, dropping the oldest', async () => {
    const { storage, data } = memory();
    for (let i = 0; i < MAX_REMEMBERED_HOSTS + 3; i += 1) {
      await saveFrame(storage, `host-${i}`, { ...saved, x: i });
    }
    const kept = Object.keys(data[OVERLAY_FRAMES_KEY] as object);
    expect(kept).toHaveLength(MAX_REMEMBERED_HOSTS);
    expect(kept).not.toContain('host-0');
    expect(kept).toContain(`host-${MAX_REMEMBERED_HOSTS + 2}`);
    // Saving an old host again makes it the newest.
    await saveFrame(storage, 'host-5', saved);
    await saveFrame(storage, 'host-new', saved);
    expect(Object.keys(data[OVERLAY_FRAMES_KEY] as object)).toContain('host-5');
  });

  it('parses only well-formed frames', () => {
    expect(parseFrame(saved)).toEqual(saved);
    expect(parseFrame({ ...saved, height: null })).toEqual({ ...saved, height: null });
    expect(parseFrame({ ...saved, extra: 'dropped' })).toEqual(saved);
    expect(parseFrame([])).toBeNull();
    expect(parseFrame('frame')).toBeNull();
    expect(parseFrame({ ...saved, width: Infinity })).toBeNull();
  });
});
