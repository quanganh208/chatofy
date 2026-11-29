import {
  DEFAULT_FRAME,
  FRAME_LIMITS,
  clampFrame,
  frameFromRect,
  loadFrame,
  movedRect,
  rectOfFrame,
  resizeCorner,
  resizedRect,
  saveFrame,
  type Corner,
  type FrameStorage,
  type OverlayFrame,
  type Rect,
  type Viewport,
} from '../../src/overlay-position';

export interface PanelFrameParts {
  /** The fixed element both surfaces sit in; its offsets place them. */
  root: HTMLElement;
  panel: HTMLElement;
  /** The title bar: pressing anywhere on it that is not a control drags. */
  header: HTMLElement;
  /** The grip in the title bar, which also moves the panel by arrow keys. */
  moveHandle: HTMLButtonElement;
  /** The corner opposite the anchor (`resizeCorner`), by pointer or arrow keys. */
  resizeHandle: HTMLButtonElement;
  /** Whose frame this is: one per site host. */
  host: string;
  /** Where frames persist; null when there is no storage (and then they do not). */
  storage: FrameStorage | null;
  /** A drag or resize is starting: close anything floating beside the panel. */
  onInteract: () => void;
}

type Gesture = {
  kind: 'move' | 'resize';
  pointerId: number;
  x: number;
  y: number;
  start: Rect;
  /** The corner being dragged, fixed for the whole gesture. */
  corner: Corner;
};

/** Keyboard moves are saved once the keys go quiet, not on every press. */
const SAVE_DELAY_MS = 400;

const viewport = (): Viewport => ({ width: window.innerWidth, height: window.innerHeight });

/**
 * Where the panel floats, and the three ways to change that: drag the title bar,
 * drag the corner, or use the arrow keys on either.
 *
 * Pointer events with `setPointerCapture`, so one code path serves a mouse, a
 * finger and a pen, and a drag that leaves the panel's box keeps tracking.
 * The geometry is all in `src/overlay-position.ts`, where it is tested; this file
 * only reads the DOM and writes the inline styles that rule computed.
 *
 * The frame is remembered per site host in `chrome.storage.local`, and is always
 * clamped back inside the viewport before it is drawn — on load, when the window
 * resizes, at every pointer move. What is clamped is what is drawn; what is saved
 * is only ever what the reader chose, so a window shrunk for a moment does not
 * overwrite where they put the panel.
 */
export class PanelFrame {
  private frame: OverlayFrame = DEFAULT_FRAME;
  private gesture: Gesture | null = null;
  private saveTimer: ReturnType<typeof setTimeout> | undefined;
  private destroyed = false;
  /** Set once the reader moves or resizes the panel, by pointer or keyboard. */
  private chosen = false;

  constructor(private readonly parts: PanelFrameParts) {
    parts.header.addEventListener('pointerdown', (event) => this.begin(event, 'move'));
    parts.resizeHandle.addEventListener('pointerdown', (event) => this.begin(event, 'resize'));
    for (const target of [parts.header, parts.resizeHandle]) {
      target.addEventListener('pointermove', (event) => this.track(event));
      target.addEventListener('pointerup', (event) => this.end(event));
      target.addEventListener('pointercancel', (event) => this.end(event));
      target.addEventListener('lostpointercapture', (event) => this.end(event));
    }
    parts.moveHandle.addEventListener('keydown', (event) => this.onKey(event, 'move'));
    parts.resizeHandle.addEventListener('keydown', (event) => this.onKey(event, 'resize'));
    window.addEventListener('resize', this.onViewportChange);

    this.apply();
    if (parts.storage) {
      void loadFrame(parts.storage, parts.host).then((frame) => {
        // A drag running, or a move already made by pointer or arrow key, before
        // storage answered is the reader's newer choice.
        if (this.destroyed || this.gesture || this.chosen) return;
        this.frame = frame;
        this.apply();
      });
    }
  }

  destroy(): void {
    this.destroyed = true;
    window.removeEventListener('resize', this.onViewportChange);
    if (this.saveTimer !== undefined) {
      clearTimeout(this.saveTimer);
      this.flushSave();
    }
  }

  /**
   * Draw the saved frame, clamped to the viewport as it is now.
   *
   * Placed by its anchored edges rather than by a top-left point, so a
   * content-sized panel parked at the bottom grows upward and one at the top
   * grows downward, and the collapsed pill sits at the same corner.
   */
  apply(): void {
    const { root, panel } = this.parts;
    const clamped = clampFrame(this.frame, viewport());
    root.classList.toggle('anchor-left', clamped.horizontal === 'left');
    const corner = resizeCorner(clamped);
    panel.dataset.resizeFrom = `${corner.vertical}-${corner.horizontal}`;
    root.style.left = clamped.horizontal === 'left' ? `${clamped.x}px` : '';
    root.style.right = clamped.horizontal === 'right' ? `${clamped.x}px` : '';
    root.style.top = clamped.vertical === 'top' ? `${clamped.y}px` : '';
    root.style.bottom = clamped.vertical === 'bottom' ? `${clamped.y}px` : '';
    panel.style.width = `${clamped.width}px`;
    panel.style.height = clamped.height === null ? '' : `${clamped.height}px`;
    panel.style.maxHeight = `${clamped.maxHeight}px`;
  }

  /** The box the panel occupies now. */
  private currentRect(): Rect {
    const box = this.parts.panel.getBoundingClientRect();
    const clamped = clampFrame(this.frame, viewport());
    // A panel that has not been laid out (hidden, or in a test DOM) reports zero;
    // the frame's own numbers are the better answer then.
    if (box.width === 0 && box.height === 0) return rectOfFrame(clamped, viewport(), 0);
    return { left: box.left, top: box.top, width: box.width, height: box.height };
  }

  /** Draw a box directly, by its top-left corner, while a gesture is running. */
  private drawRect(rect: Rect, sized: boolean): void {
    const { root, panel } = this.parts;
    root.classList.remove('anchor-left');
    root.style.right = '';
    root.style.bottom = '';
    root.style.left = `${rect.left}px`;
    root.style.top = `${rect.top}px`;
    panel.style.width = `${rect.width}px`;
    if (sized) {
      panel.style.height = `${rect.height}px`;
      panel.style.maxHeight = `${rect.height}px`;
    }
  }

  private begin(event: PointerEvent, kind: Gesture['kind']): void {
    if (event.button !== 0 || this.gesture) return;
    if (kind === 'move') {
      // The title bar's own controls — collapse — are pressed, not dragged. The
      // grip is the exception: it IS the handle.
      const control = (event.target as Element | null)?.closest?.('button');
      if (control && control !== this.parts.moveHandle) return;
    }
    event.preventDefault();
    const target = event.currentTarget as HTMLElement;
    target.setPointerCapture(event.pointerId);
    this.parts.onInteract();
    this.parts.panel.classList.add(kind === 'move' ? 'moving' : 'resizing');
    this.gesture = {
      kind,
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      start: this.currentRect(),
      corner: resizeCorner(this.frame),
    };
  }

  private track(event: PointerEvent): void {
    const gesture = this.gesture;
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    if (gesture.kind === 'move') {
      this.drawRect(movedRect(gesture.start, dx, dy, viewport()), false);
    } else {
      this.drawRect(resizedRect(gesture.start, dx, dy, viewport(), gesture.corner), true);
    }
  }

  private end(event: PointerEvent): void {
    const gesture = this.gesture;
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    this.gesture = null;
    this.parts.panel.classList.remove('moving', 'resizing');
    const rect = this.currentRect();
    const { start } = gesture;
    if (
      rect.left === start.left &&
      rect.top === start.top &&
      rect.width === start.width &&
      rect.height === start.height
    ) {
      // A press that did not move anything: nothing to remember.
      this.apply();
      return;
    }
    // A drag keeps a content-sized panel content-sized; a resize fixes its height.
    const height = gesture.kind === 'resize' ? rect.height : this.frame.height;
    this.commit(frameFromRect(rect, viewport(), height), true);
  }

  private onKey(event: KeyboardEvent, kind: Gesture['kind']): void {
    const step = event.shiftKey ? FRAME_LIMITS.keyStep * 4 : FRAME_LIMITS.keyStep;
    const deltas: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const delta = deltas[event.key];
    if (!delta) return;
    event.preventDefault();
    this.parts.onInteract();
    const start = this.currentRect();
    const rect =
      kind === 'move'
        ? movedRect(start, delta[0], delta[1], viewport())
        : // The arrow moves the handle, as the pointer would.
          resizedRect(start, delta[0], delta[1], viewport(), resizeCorner(this.frame));
    const height = kind === 'resize' ? rect.height : this.frame.height;
    this.commit(frameFromRect(rect, viewport(), height), false);
  }

  private commit(frame: OverlayFrame, immediately: boolean): void {
    this.chosen = true;
    this.frame = frame;
    this.apply();
    if (this.saveTimer !== undefined) clearTimeout(this.saveTimer);
    this.saveTimer = undefined;
    if (immediately) {
      this.flushSave();
      return;
    }
    this.saveTimer = setTimeout(() => {
      this.saveTimer = undefined;
      this.flushSave();
    }, SAVE_DELAY_MS);
  }

  private flushSave(): void {
    if (!this.parts.storage) return;
    // A position that was not saved still stands on screen; there is nothing the
    // reader could do about a failed write, so it is not reported to them.
    void saveFrame(this.parts.storage, this.parts.host, this.frame).catch(() => undefined);
  }

  private readonly onViewportChange = (): void => {
    if (!this.gesture) this.apply();
  };
}

/**
 * `chrome.storage.local` as a {@link FrameStorage}, or null where the content
 * script has none — a page torn down mid-load, or a test without the API.
 */
export function chromeFrameStorage(): FrameStorage | null {
  const local = typeof chrome === 'undefined' ? undefined : chrome.storage?.local;
  if (!local) return null;
  return {
    get: (key) => local.get(key),
    set: (items) => local.set(items),
  };
}
