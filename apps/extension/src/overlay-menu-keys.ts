/**
 * Keyboard behaviour of the overlay's menus, as a pure function of the key.
 *
 * The overlay draws its own listbox inside the closed shadow root rather than a
 * native `<select>`, so the keyboard contract a select gives for free has to be
 * written out — and the part that must not regress is here, testable without a
 * DOM. It follows the WAI-ARIA listbox pattern: arrows move the active option
 * without wrapping, Home and End jump, Enter and Space choose, Escape and Tab
 * close without choosing.
 */

export type MenuAction =
  | { kind: 'move'; index: number }
  | { kind: 'choose'; index: number }
  | { kind: 'close' }
  | { kind: 'none' };

/** What a key press does inside an open menu of `count` options. */
export function menuKeyAction(key: string, active: number, count: number): MenuAction {
  if (count <= 0) return key === 'Escape' || key === 'Tab' ? { kind: 'close' } : { kind: 'none' };
  const last = count - 1;
  const current = Math.min(Math.max(active, 0), last);
  switch (key) {
    case 'ArrowDown':
      return { kind: 'move', index: Math.min(current + 1, last) };
    case 'ArrowUp':
      return { kind: 'move', index: Math.max(current - 1, 0) };
    case 'Home':
    case 'PageUp':
      return { kind: 'move', index: 0 };
    case 'End':
    case 'PageDown':
      return { kind: 'move', index: last };
    case 'Enter':
    case ' ':
      return { kind: 'choose', index: current };
    case 'Escape':
    case 'Tab':
      return { kind: 'close' };
    default:
      return { kind: 'none' };
  }
}

/** Whether a key pressed on the closed menu button opens it. */
export function opensMenu(key: string): boolean {
  return key === 'ArrowDown' || key === 'ArrowUp' || key === 'Enter' || key === ' ';
}
