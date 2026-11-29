/**
 * Where the overlay panel sits and how big it is, as pure functions.
 *
 * The panel floats over someone else's meeting, so the one rule everything here
 * serves is that it can never end up somewhere the reader cannot reach it. A saved
 * position comes from a window that may have been larger, a viewport shrinks under
 * a panel that is open, and a short window must still show the header (which
 * carries the recording indicator) and the footer (which carries Stop). Every frame
 * that reaches the DOM goes through {@link clampFrame} first.
 *
 * A frame is stored relative to the corner it is nearest to, not as a top-left
 * point. The default panel lives bottom-right; anchored to the top-left instead, it
 * would drift away from that corner every time the window grew. Anchoring to the
 * nearest corner keeps a panel parked in any corner parked there.
 *
 * Kept out of `entrypoints/`, which the unit suite does not cover, and free of DOM
 * types, so it is tested without one.
 */

export type HorizontalEdge = 'left' | 'right';
export type VerticalEdge = 'top' | 'bottom';

/** The panel's placement, as persisted per site host. */
export interface OverlayFrame {
  horizontal: HorizontalEdge;
  vertical: VerticalEdge;
  /** Distance from the anchored horizontal viewport edge to the panel's same edge. */
  x: number;
  /** Distance from the anchored vertical viewport edge to the panel's same edge. */
  y: number;
  width: number;
  /** `null` until the reader resizes: the panel is then as tall as its content. */
  height: number | null;
}

/** A frame after clamping, carrying the height cap the content-sized panel needs. */
export interface ClampedFrame extends OverlayFrame {
  /** The tallest the panel may draw at this viewport, in px. */
  maxHeight: number;
}

export interface Viewport {
  width: number;
  height: number;
}

/** A box in viewport coordinates, as `getBoundingClientRect` reports it. */
export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export const FRAME_LIMITS = {
  /** Kept clear between the panel and every viewport edge. */
  margin: 8,
  minWidth: 300,
  maxWidth: 640,
  /**
   * The shortest a resized panel may be: header, a line of transcript, footer.
   * A viewport shorter than this gets a panel as tall as the viewport allows, and
   * the transcript is what yields (`.lines` carries `min-height: 0`).
   */
  minHeight: 220,
  maxHeight: 900,
  /** The cap on a content-sized panel, so a long call does not fill the corner. */
  autoMaxHeight: 460,
  /** How far one arrow key press moves or resizes the panel. */
  keyStep: 16,
} as const;

/** Bottom-right, as the overlay has always opened. */
export const DEFAULT_FRAME: OverlayFrame = {
  horizontal: 'right',
  vertical: 'bottom',
  x: 16,
  y: 16,
  width: 360,
  height: null,
};

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), Math.max(min, max));

/**
 * Bring a frame back inside the viewport.
 *
 * Size first, then position, because the room a panel has to move in depends on
 * how big it is. A viewport narrower than the minimum width gets a panel exactly
 * as wide as fits — never wider, which is the off-screen case.
 */
export function clampFrame(frame: OverlayFrame, viewport: Viewport): ClampedFrame {
  const { margin } = FRAME_LIMITS;
  const roomWidth = Math.max(0, viewport.width - margin * 2);
  const roomHeight = Math.max(0, viewport.height - margin * 2);

  const width = clamp(
    frame.width,
    Math.min(FRAME_LIMITS.minWidth, roomWidth),
    Math.min(FRAME_LIMITS.maxWidth, roomWidth),
  );
  const x = clamp(frame.x, margin, viewport.width - margin - width);

  if (frame.height !== null) {
    const height = clamp(
      frame.height,
      Math.min(FRAME_LIMITS.minHeight, roomHeight),
      Math.min(FRAME_LIMITS.maxHeight, roomHeight),
    );
    const y = clamp(frame.y, margin, viewport.height - margin - height);
    return { ...frame, x, y, width, height, maxHeight: height };
  }

  // Content-sized: the panel grows away from its anchored edge, so the room it has
  // is what lies between that edge's offset and the far margin. The offset is held
  // back far enough that the room never drops under the minimum height.
  const floor = Math.min(FRAME_LIMITS.minHeight, roomHeight);
  const y = clamp(frame.y, margin, viewport.height - margin - floor);
  const maxHeight = Math.max(0, Math.min(FRAME_LIMITS.autoMaxHeight, viewport.height - margin - y));
  return { ...frame, x, y, width, height: null, maxHeight };
}

/**
 * The box a clamped frame occupies, given the height the panel actually drew at.
 *
 * `drawnHeight` is needed for a content-sized panel anchored to the bottom: its
 * top depends on how tall its content made it.
 */
export function rectOfFrame(frame: ClampedFrame, viewport: Viewport, drawnHeight: number): Rect {
  const height = frame.height ?? drawnHeight;
  const left = frame.horizontal === 'left' ? frame.x : viewport.width - frame.x - frame.width;
  const top = frame.vertical === 'top' ? frame.y : viewport.height - frame.y - height;
  return { left, top, width: frame.width, height };
}

/**
 * The frame a box describes, anchored to the corner its centre is nearest to.
 *
 * Called when a drag or resize ends, so what is saved is relative to where the
 * reader actually left the panel. `height` is passed separately because a drag
 * leaves a content-sized panel content-sized; only a resize fixes its height.
 */
export function frameFromRect(rect: Rect, viewport: Viewport, height: number | null): OverlayFrame {
  const horizontal: HorizontalEdge =
    rect.left + rect.width / 2 < viewport.width / 2 ? 'left' : 'right';
  const vertical: VerticalEdge =
    rect.top + rect.height / 2 < viewport.height / 2 ? 'top' : 'bottom';
  return {
    horizontal,
    vertical,
    x: Math.round(horizontal === 'left' ? rect.left : viewport.width - rect.left - rect.width),
    y: Math.round(vertical === 'top' ? rect.top : viewport.height - rect.top - rect.height),
    width: Math.round(rect.width),
    height: height === null ? null : Math.round(height),
  };
}

/** A box moved by a pointer or key delta, kept inside the viewport. */
export function movedRect(start: Rect, dx: number, dy: number, viewport: Viewport): Rect {
  const { margin } = FRAME_LIMITS;
  return {
    ...start,
    left: clamp(start.left + dx, margin, viewport.width - margin - start.width),
    top: clamp(start.top + dy, margin, viewport.height - margin - start.height),
  };
}

/** Which corner of the panel a resize is dragging. */
export interface Corner {
  horizontal: HorizontalEdge;
  vertical: VerticalEdge;
}

/**
 * The corner the resize handle sits on: the one diagonally opposite the corner
 * the panel is anchored to.
 *
 * A handle at the anchored corner is useless — a panel parked bottom-right has
 * one margin of room past its bottom-right corner, so dragging it there could
 * grow the panel by a few pixels at most. The opposite corner always faces the
 * open viewport.
 */
export function resizeCorner(frame: Pick<OverlayFrame, 'horizontal' | 'vertical'>): Corner {
  return {
    horizontal: frame.horizontal === 'right' ? 'left' : 'right',
    vertical: frame.vertical === 'bottom' ? 'top' : 'bottom',
  };
}

/** One axis of a resize: the dragged edge moves, the opposite edge stays put. */
function resizeAxis(
  start: number,
  size: number,
  delta: number,
  draggedEnd: boolean,
  extent: number,
  min: number,
  max: number,
): [number, number] {
  const { margin } = FRAME_LIMITS;
  if (draggedEnd) {
    const room = extent - margin - start;
    return [start, clamp(size + delta, Math.min(min, room), Math.min(max, room))];
  }
  const fixedEnd = start + size;
  const room = fixedEnd - margin;
  const next = clamp(size - delta, Math.min(min, room), Math.min(max, room));
  return [fixedEnd - next, next];
}

/**
 * A box resized by dragging one corner, kept inside the size limits and the
 * viewport. The diagonally opposite corner stays where it was.
 */
export function resizedRect(
  start: Rect,
  dx: number,
  dy: number,
  viewport: Viewport,
  corner: Corner,
): Rect {
  const [left, width] = resizeAxis(
    start.left,
    start.width,
    dx,
    corner.horizontal === 'right',
    viewport.width,
    FRAME_LIMITS.minWidth,
    FRAME_LIMITS.maxWidth,
  );
  const [top, height] = resizeAxis(
    start.top,
    start.height,
    dy,
    corner.vertical === 'bottom',
    viewport.height,
    FRAME_LIMITS.minHeight,
    FRAME_LIMITS.maxHeight,
  );
  return { left, top, width, height };
}

// ---------------------------------------------------------------- persistence

/** One storage key for every host, so the overlay owns exactly one entry. */
export const OVERLAY_FRAMES_KEY = 'chatofy.overlayFrames';

/**
 * How many hosts are remembered. Zoom serves its web client from per-region
 * subdomains, so the set is open-ended in principle; the oldest go first.
 */
export const MAX_REMEMBERED_HOSTS = 20;

/** The slice of `chrome.storage.local` this module needs, so tests can fake it. */
export interface FrameStorage {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
}

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

/**
 * A stored frame, or null when what is stored is not one.
 *
 * Storage is a boundary: it outlives versions of this code, and anything else in
 * the extension can write the key. A malformed entry is dropped rather than
 * repaired, which falls back to the default corner.
 */
export function parseFrame(value: unknown): OverlayFrame | null {
  if (typeof value !== 'object' || value === null) return null;
  const v = value as Record<string, unknown>;
  if (v.horizontal !== 'left' && v.horizontal !== 'right') return null;
  if (v.vertical !== 'top' && v.vertical !== 'bottom') return null;
  if (!isFiniteNumber(v.x) || !isFiniteNumber(v.y) || !isFiniteNumber(v.width)) return null;
  if (v.height !== null && !isFiniteNumber(v.height)) return null;
  return {
    horizontal: v.horizontal,
    vertical: v.vertical,
    x: v.x,
    y: v.y,
    width: v.width,
    height: v.height,
  };
}

function storedFrames(stored: Record<string, unknown>): Record<string, unknown> {
  const all = stored[OVERLAY_FRAMES_KEY];
  return typeof all === 'object' && all !== null && !Array.isArray(all)
    ? (all as Record<string, unknown>)
    : {};
}

/** The frame saved for this host, or the default. Never rejects. */
export async function loadFrame(storage: FrameStorage, host: string): Promise<OverlayFrame> {
  try {
    const frames = storedFrames(await storage.get(OVERLAY_FRAMES_KEY));
    return parseFrame(frames[host]) ?? DEFAULT_FRAME;
  } catch {
    return DEFAULT_FRAME;
  }
}

/**
 * Remember this host's frame, keeping the others.
 *
 * Re-inserted last so the object's key order is most-recent-last, which is what
 * the bound trims by. Rejects when storage does; the caller decides whether a
 * position that was not saved matters (it does not: the panel is still where the
 * reader put it).
 */
export async function saveFrame(
  storage: FrameStorage,
  host: string,
  frame: OverlayFrame,
): Promise<void> {
  const frames = storedFrames(await storage.get(OVERLAY_FRAMES_KEY));
  const next: Record<string, OverlayFrame> = {};
  for (const [key, value] of Object.entries(frames)) {
    const parsed = key === host ? null : parseFrame(value);
    if (parsed) next[key] = parsed;
  }
  next[host] = frame;
  const keys = Object.keys(next);
  for (const key of keys.slice(0, Math.max(0, keys.length - MAX_REMEMBERED_HOSTS))) {
    delete next[key];
  }
  await storage.set({ [OVERLAY_FRAMES_KEY]: next });
}
