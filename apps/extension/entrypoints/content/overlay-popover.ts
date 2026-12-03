import { opensMenu } from '../../src/overlay-menu-keys';
import { placeBeside } from './overlay-menu';

/** Space kept between an opened panel and the frame it opens over. */
const FRAME_GAP = 8;
/** The least distance a panel keeps from the viewport's edge. */
const VIEWPORT_GAP = 4;

/**
 * Open `element` over `frame`, its right edge on the frame's inner right edge
 * and its bottom {@link FRAME_GAP} above the frame, inside the viewport.
 *
 * Anchored at the button alone, the quick settings panel ran past the overlay's
 * right edge (and further on a narrow overlay) and its bottom sat on the Stop
 * button beside it. Aligning to the footer keeps it inside the overlay and off
 * the row it was opened from. Falls back to below the frame when there is no
 * room above.
 */
export function placeOver(frame: HTMLElement, element: HTMLElement): void {
  const rect = frame.getBoundingClientRect();
  const inset = Number.parseFloat(getComputedStyle(frame).paddingRight) || 0;
  const width = element.offsetWidth;
  const height = element.offsetHeight;
  const maxLeft = Math.max(VIEWPORT_GAP, window.innerWidth - width - VIEWPORT_GAP);
  const left = Math.min(Math.max(VIEWPORT_GAP, rect.right - inset - width), maxLeft);
  const above = rect.top - FRAME_GAP - height;
  const top =
    above >= VIEWPORT_GAP
      ? above
      : Math.min(rect.bottom + FRAME_GAP, window.innerHeight - height - VIEWPORT_GAP);
  element.style.left = `${left}px`;
  element.style.top = `${Math.max(VIEWPORT_GAP, top)}px`;
}

/**
 * A message to the worker, answered or not. Never rejects into the page: a
 * worker restarting is normal, and the overlay reads "no answer" as such.
 */
export function toWorker(message: Record<string, unknown>): Promise<unknown> {
  return chrome.runtime.sendMessage({ to: 'worker', ...message }).catch(() => undefined);
}

/** A plain overlay button; every string goes in as text. */
export function overlayButton(className: string, text: string, label?: string): HTMLButtonElement {
  const element = document.createElement('button');
  element.type = 'button';
  element.className = className;
  element.textContent = text;
  if (label) element.setAttribute('aria-label', label);
  return element;
}

/**
 * An on/off row: a button with `role="switch"`, its track drawn beside the
 * text, so the whole row is the hit target. The footer's outbound switch and
 * the quick settings' read-aloud switch.
 */
export function createOverlaySwitch(label: string): HTMLButtonElement {
  const button = overlayButton('switch', '');
  button.setAttribute('role', 'switch');
  button.setAttribute('aria-checked', 'false');
  const track = document.createElement('span');
  track.className = 'switch-track';
  track.setAttribute('aria-hidden', 'true');
  const knob = document.createElement('span');
  knob.className = 'switch-knob';
  track.append(knob);
  const text = document.createElement('span');
  text.textContent = label;
  button.append(track, text);
  return button;
}

export interface OverlayPopoverOptions {
  /** The accessible name of the button and of the panel it opens. */
  label: string;
  /** What the closed button shows: text, or an icon the label names. */
  face: string | Element;
  /**
   * The row the button sits in. When given, the panel opens over it (see
   * {@link placeOver}) instead of beside the button.
   */
  frame?: HTMLElement;
  /** The panel's id, unique inside the shadow root. */
  id: string;
  /** Where the panel is drawn: inside the shadow root, outside the overlay panel. */
  layer: HTMLElement;
  /** The overlay's host, so a press anywhere on the page can close it. */
  host: HTMLElement;
  /** A press on this path is inside the popover too: a list opened from it. */
  owns: (path: readonly EventTarget[]) => boolean;
  /** Before the panel shows. */
  onOpen: () => void;
  /** After it hides, whatever closed it. */
  onClose: () => void;
}

/**
 * A button that opens a small non-modal panel in the overlay's layer.
 *
 * The same lifecycle an {@link OverlayMenu} list has, for the same reasons
 * (`overlay-menu.ts`): placed beside its button so the panel's rounded overflow
 * cannot clip it; closed by a press outside — caught on the window in the
 * capture phase, which a meeting page cannot swallow — by a resize, and by
 * Escape, with focus handed back to the button. The arrow keys, Enter and Space
 * open it from the button, as they open a menu.
 *
 * Tab off the last control, or Shift+Tab off the first, also closes it and
 * hands focus back: the panel sits in the layer ahead of the whole overlay
 * panel, so a Tab left to run from its edge would land somewhere unrelated.
 */
export class OverlayPopover {
  readonly button: HTMLButtonElement;
  readonly panel: HTMLDivElement;

  constructor(private readonly config: OverlayPopoverOptions) {
    const text = typeof config.face === 'string' ? config.face : '';
    this.button = overlayButton('menu-button quick-button', text, config.label);
    if (typeof config.face !== 'string') this.button.append(config.face);
    this.button.title = config.label;
    this.button.setAttribute('aria-haspopup', 'dialog');
    this.button.setAttribute('aria-expanded', 'false');
    this.button.setAttribute('aria-controls', config.id);
    this.button.addEventListener('click', () => (this.isOpen ? this.close(true) : this.open()));
    this.button.addEventListener('keydown', (event) => {
      if (this.isOpen || !opensMenu(event.key)) return;
      event.preventDefault();
      this.open();
    });

    // Appended now, before any menu built inside it, so their lists come later
    // in the layer and paint over it.
    this.panel = document.createElement('div');
    this.panel.className = 'quick';
    this.panel.id = config.id;
    this.panel.setAttribute('role', 'dialog');
    this.panel.setAttribute('aria-label', config.label);
    this.panel.hidden = true;
    this.panel.addEventListener('keydown', (event) => this.onKey(event));
    config.layer.append(this.panel);
  }

  get isOpen(): boolean {
    return !this.panel.hidden;
  }

  /** Close without changing anything. `refocus` returns focus to the button. */
  close(refocus = false): void {
    if (!this.isOpen) return;
    this.panel.hidden = true;
    this.button.setAttribute('aria-expanded', 'false');
    window.removeEventListener('pointerdown', this.onPagePointer, true);
    this.config.layer.removeEventListener('pointerdown', this.onOverlayPointer);
    window.removeEventListener('resize', this.onViewportChange);
    this.config.onClose();
    if (refocus) this.button.focus();
  }

  destroy(): void {
    this.close();
    this.panel.remove();
  }

  private open(): void {
    if (this.button.disabled) return;
    this.config.onOpen();
    this.panel.hidden = false;
    this.button.setAttribute('aria-expanded', 'true');
    if (this.config.frame) placeOver(this.config.frame, this.panel);
    else placeBeside(this.button, this.panel);
    this.focusable()[0]?.focus();
    window.addEventListener('pointerdown', this.onPagePointer, true);
    this.config.layer.addEventListener('pointerdown', this.onOverlayPointer);
    window.addEventListener('resize', this.onViewportChange);
  }

  private readonly onPagePointer = (event: PointerEvent): void => {
    // From outside a closed shadow root the path stops at the host, so a press
    // that includes it came from inside the overlay and is the layer's to judge.
    if (!event.composedPath().includes(this.config.host)) this.close();
  };

  private readonly onOverlayPointer = (event: PointerEvent): void => {
    const path = event.composedPath();
    if (path.includes(this.panel) || path.includes(this.button) || this.config.owns(path)) return;
    this.close();
  };

  private readonly onViewportChange = (): void => this.close();

  private onKey(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.close(true);
      return;
    }
    if (event.key !== 'Tab') return;
    const focusable = this.focusable();
    // The overlay's shadow root, or a document where the panel stands alone:
    // both say what holds focus.
    const root = this.panel.getRootNode();
    const active =
      root instanceof ShadowRoot || root instanceof Document ? root.activeElement : null;
    if (event.shiftKey && active === focusable[0]) {
      event.preventDefault();
      this.close(true);
    } else if (!event.shiftKey && active === focusable[focusable.length - 1]) {
      // Not prevented: the browser's own Tab then moves on from the button.
      this.close(true);
    }
  }

  /** Enabled controls in rows that are showing, in document order. */
  private focusable(): HTMLElement[] {
    return [
      ...this.panel.querySelectorAll<HTMLButtonElement | HTMLInputElement>('button, input'),
    ].filter((element) => !element.disabled && element.closest('[hidden]') === null);
  }
}
