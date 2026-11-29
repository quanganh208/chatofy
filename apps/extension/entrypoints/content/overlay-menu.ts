import { menuKeyAction, opensMenu } from '../../src/overlay-menu-keys';

/** One choice in an {@link OverlayMenu}. */
export interface MenuOption<V extends string> {
  value: V;
  /** What the open menu lists. */
  label: string;
  /** What the closed button shows. The label when absent. */
  short?: string;
}

export interface OverlayMenuOptions<V extends string> {
  /** The accessible name, in product vocabulary: "Translate", "Voice". */
  label: string;
  options: ReadonlyArray<MenuOption<V>>;
  /** Where the open list is drawn: inside the shadow root, outside the panel. */
  layer: HTMLElement;
  /** The overlay's host, so a press anywhere on the page can close the menu. */
  host: HTMLElement;
  /** Prefix for the list's id, unique inside the shadow root. */
  id: string;
  onChoose: (value: V) => void;
}

/** Room kept between the open list and the viewport edge, and its button. */
const GAP = 4;

/**
 * Put a fixed element beside its button: below it when it fits, above it
 * otherwise, and always inside the viewport. Shared by the menus and the quick
 * settings panel, which are drawn in the layer rather than inside the panel so
 * its rounded overflow cannot clip them.
 */
export function placeBeside(button: HTMLElement, element: HTMLElement): void {
  const anchor = button.getBoundingClientRect();
  const height = element.offsetHeight;
  const width = Math.max(element.offsetWidth, anchor.width);
  const below = window.innerHeight - anchor.bottom - GAP;
  const top =
    below >= height || anchor.top < height + GAP
      ? Math.min(anchor.bottom + GAP, Math.max(GAP, window.innerHeight - height - GAP))
      : anchor.top - GAP - height;
  const left = Math.min(Math.max(GAP, anchor.left), Math.max(GAP, window.innerWidth - width - GAP));
  element.style.top = `${Math.max(GAP, top)}px`;
  element.style.left = `${left}px`;
}

/**
 * A button that opens a listbox, drawn inside the closed shadow root.
 *
 * Replaces the native `<select>` the overlay used to carry. A native select's
 * popup is drawn by the browser in the OS theme, which on a light-mode laptop is
 * a white list over a dark call — the one thing the overlay's single night ground
 * exists to prevent — and its closed face cannot be made to read "EN → VI".
 *
 * The keyboard contract a select gives for free is written out instead, in
 * `src/overlay-menu-keys.ts` where it is tested: the button opens on arrows,
 * Enter and Space; inside, arrows and Home/End move, Enter/Space choose, Escape
 * and Tab close. Focus moves onto the options, so the overlay's own
 * `:focus-visible` ring shows where it is, and comes back to the button on close.
 *
 * Every string goes in as `textContent`, like everything else in the overlay.
 */
export class OverlayMenu<V extends string> {
  readonly button: HTMLButtonElement;
  private readonly face: HTMLSpanElement;
  private readonly list: HTMLUListElement;
  private items: HTMLLIElement[] = [];
  private options: ReadonlyArray<MenuOption<V>>;
  private current: V;
  private active = 0;

  constructor(private readonly config: OverlayMenuOptions<V>) {
    const [first] = config.options;
    if (!first) throw new Error('an overlay menu needs at least one option');
    this.options = config.options;
    this.current = first.value;

    this.button = document.createElement('button');
    this.button.type = 'button';
    this.button.className = 'menu-button';
    this.button.setAttribute('aria-haspopup', 'listbox');
    this.button.setAttribute('aria-expanded', 'false');
    this.button.setAttribute('aria-controls', `${config.id}-list`);
    this.face = document.createElement('span');
    const caret = document.createElement('span');
    caret.className = 'menu-caret';
    caret.setAttribute('aria-hidden', 'true');
    caret.textContent = '▾';
    this.button.append(this.face, caret);

    this.list = document.createElement('ul');
    this.list.className = 'menu';
    this.list.id = `${config.id}-list`;
    this.list.setAttribute('role', 'listbox');
    this.list.setAttribute('aria-label', config.label);
    this.list.hidden = true;
    this.buildItems();
    config.layer.append(this.list);

    this.button.addEventListener('click', () => (this.isOpen ? this.close(true) : this.open()));
    this.button.addEventListener('keydown', (event) => {
      if (this.isOpen || !opensMenu(event.key)) return;
      event.preventDefault();
      this.open(event.key === 'ArrowUp' ? this.options.length - 1 : undefined);
    });
    this.list.addEventListener('keydown', (event) => this.onListKey(event));
    this.paint();
  }

  get value(): V {
    return this.current;
  }

  get isOpen(): boolean {
    return !this.list.hidden;
  }

  /**
   * Replace the choices, for a list that arrives after the menu is built (the
   * voice catalog). The value stays when it is still offered and otherwise falls
   * to the first choice; an open list stays open, on the same value, with the
   * same keys.
   */
  setOptions(options: ReadonlyArray<MenuOption<V>>): void {
    const [first] = options;
    if (!first) return;
    this.options = options;
    if (!options.some((option) => option.value === this.current)) this.current = first.value;
    this.buildItems();
    this.paint();
    if (!this.isOpen) return;
    placeBeside(this.button, this.list);
    this.focusOption(this.indexOf(this.current));
  }

  /** Whether an event's path runs through this menu's button or its open list. */
  owns(path: readonly EventTarget[]): boolean {
    return path.includes(this.button) || path.includes(this.list);
  }

  /** Show a value chosen elsewhere — the popup, or the worker's stored settings. */
  setValue(value: V): void {
    if (!this.options.some((option) => option.value === value)) return;
    this.current = value;
    this.paint();
  }

  /** Close without choosing. `refocus` returns focus to the button. */
  close(refocus = false): void {
    if (!this.isOpen) return;
    this.list.hidden = true;
    this.button.setAttribute('aria-expanded', 'false');
    window.removeEventListener('pointerdown', this.onPagePointer, true);
    this.config.layer.removeEventListener('pointerdown', this.onOverlayPointer);
    window.removeEventListener('resize', this.onViewportChange);
    if (refocus) this.button.focus();
  }

  /** Remove the list from the layer; the button goes with whatever holds it. */
  destroy(): void {
    this.close();
    this.list.remove();
  }

  private open(focusIndex?: number): void {
    this.list.hidden = false;
    this.button.setAttribute('aria-expanded', 'true');
    placeBeside(this.button, this.list);
    this.focusOption(focusIndex ?? this.indexOf(this.current));
    // Capture phase on the window, which the meeting page cannot swallow: a page
    // that stops `pointerdown` on its own elements would otherwise keep the menu
    // open on a press outside it. A press inside the overlay reaches this too,
    // and is passed over (see `onPagePointer`) for the listener on the layer,
    // which sees inside the shadow.
    window.addEventListener('pointerdown', this.onPagePointer, true);
    this.config.layer.addEventListener('pointerdown', this.onOverlayPointer);
    window.addEventListener('resize', this.onViewportChange);
  }

  private buildItems(): void {
    this.items = this.options.map((option, index) => {
      const item = document.createElement('li');
      item.className = 'menu-option';
      item.setAttribute('role', 'option');
      item.tabIndex = -1;
      const check = document.createElement('span');
      check.className = 'menu-check';
      check.setAttribute('aria-hidden', 'true');
      const text = document.createElement('span');
      text.textContent = option.label;
      item.append(check, text);
      item.addEventListener('click', () => this.choose(index));
      item.addEventListener('pointermove', () => this.focusOption(index));
      return item;
    });
    this.list.replaceChildren(...this.items);
  }

  private readonly onPagePointer = (event: PointerEvent): void => {
    // From outside a closed shadow root the path stops at the host, so a press
    // that includes it came from inside the overlay and is the layer's to judge.
    if (!event.composedPath().includes(this.config.host)) this.close();
  };

  private readonly onOverlayPointer = (event: PointerEvent): void => {
    const path = event.composedPath();
    if (!this.owns(path)) this.close();
  };

  private readonly onViewportChange = (): void => this.close();

  private onListKey(event: KeyboardEvent): void {
    const action = menuKeyAction(event.key, this.active, this.options.length);
    if (action.kind === 'none') return;
    // Tab moves on as it would from the menu button; everything else is ours.
    // Focus goes back to the button before the browser's own Tab runs, so the
    // move starts there and not from the hidden option, which sits in the layer
    // ahead of the whole panel.
    if (event.key !== 'Tab') event.preventDefault();
    if (action.kind === 'move') this.focusOption(action.index);
    else if (action.kind === 'choose') this.choose(action.index);
    else this.close(true);
  }

  private choose(index: number): void {
    const option = this.options[index];
    if (!option) return;
    const changed = option.value !== this.current;
    this.current = option.value;
    this.paint();
    this.close(true);
    if (changed) this.config.onChoose(option.value);
  }

  private focusOption(index: number): void {
    const item = this.items[index];
    if (!item) return;
    this.active = index;
    item.focus();
  }

  private indexOf(value: V): number {
    return Math.max(
      0,
      this.options.findIndex((option) => option.value === value),
    );
  }

  private paint(): void {
    const option = this.options[this.indexOf(this.current)];
    if (!option) return;
    this.face.textContent = option.short ?? option.label;
    // The full choice, not the abbreviation: "EN → VI" is a face, not a name.
    this.button.setAttribute('aria-label', `${this.config.label}: ${option.label}`);
    this.items.forEach((item, index) => {
      const selected = this.options[index]?.value === this.current;
      item.setAttribute('aria-selected', String(selected));
      const check = item.firstElementChild;
      if (check) check.textContent = selected ? '✓' : '';
    });
  }
}
