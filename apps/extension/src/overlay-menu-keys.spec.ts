// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Overlay } from '../entrypoints/content/overlay';
import { menuKeyAction, opensMenu } from './overlay-menu-keys';
import type { OverlayState } from './messages';

/**
 * The overlay's menus replace native selects, so the keyboard contract a select
 * gives for free is written out and pinned here: once as the pure rule, once on
 * the built menu inside the shadow root.
 */

describe('menuKeyAction', () => {
  it('moves without wrapping', () => {
    expect(menuKeyAction('ArrowDown', 0, 3)).toEqual({ kind: 'move', index: 1 });
    expect(menuKeyAction('ArrowDown', 2, 3)).toEqual({ kind: 'move', index: 2 });
    expect(menuKeyAction('ArrowUp', 0, 3)).toEqual({ kind: 'move', index: 0 });
    expect(menuKeyAction('Home', 2, 3)).toEqual({ kind: 'move', index: 0 });
    expect(menuKeyAction('End', 0, 3)).toEqual({ kind: 'move', index: 2 });
  });

  it('chooses on Enter and Space, closes on Escape and Tab', () => {
    expect(menuKeyAction('Enter', 1, 3)).toEqual({ kind: 'choose', index: 1 });
    expect(menuKeyAction(' ', 1, 3)).toEqual({ kind: 'choose', index: 1 });
    expect(menuKeyAction('Escape', 1, 3)).toEqual({ kind: 'close' });
    expect(menuKeyAction('Tab', 1, 3)).toEqual({ kind: 'close' });
    expect(menuKeyAction('a', 1, 3)).toEqual({ kind: 'none' });
  });

  it('clamps an out-of-range active index', () => {
    expect(menuKeyAction('Enter', 9, 3)).toEqual({ kind: 'choose', index: 2 });
    expect(menuKeyAction('Enter', 0, 0)).toEqual({ kind: 'none' });
  });

  it('opens from the button on arrows, Enter and Space only', () => {
    expect(['ArrowDown', 'ArrowUp', 'Enter', ' '].every(opensMenu)).toBe(true);
    expect(opensMenu('Escape')).toBe(false);
    expect(opensMenu('a')).toBe(false);
  });
});

const sendMessage = vi.fn((_message: unknown) => Promise.resolve());
vi.stubGlobal('chrome', { runtime: { sendMessage } });

function mount(): ShadowRoot {
  const spy = vi.spyOn(Element.prototype, 'attachShadow');
  const overlay = new Overlay();
  const root = spy.mock.results[0]?.value as ShadowRoot | undefined;
  spy.mockRestore();
  if (!root) throw new Error('the overlay attached no shadow root');
  const idle: OverlayState = {
    capturing: false,
    lines: [],
    outbound: 'off',
    errors: {},
    settings: {
      languagePair: { source: 'en', target: 'vi' },
      voice: { speak: true, gender: 'female', speed: 1, volume: 1 },
      outbound: false,
    },
  };
  overlay.render({ ...idle, expand: true });
  return root;
}

const key = (target: Element, name: string) =>
  target.dispatchEvent(
    new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }),
  );

describe('the overlay voice menu', () => {
  beforeEach(() => sendMessage.mockClear());
  afterEach(() => document.body.replaceChildren());

  const parts = (root: ShadowRoot) => {
    const buttons = root.querySelectorAll<HTMLButtonElement>('.controls .menu-button');
    const voice = buttons[1];
    if (!voice) throw new Error('no voice menu');
    const list = root.getElementById(voice.getAttribute('aria-controls') ?? '');
    if (!list) throw new Error('the voice menu controls no list');
    return { voice, list };
  };

  it('is a button that controls a listbox, named in product vocabulary', () => {
    const { voice, list } = parts(mount());
    expect(voice.getAttribute('aria-haspopup')).toBe('listbox');
    expect(voice.getAttribute('aria-expanded')).toBe('false');
    expect(voice.getAttribute('aria-label')).toBe('Voice: Female voice');
    expect(list.getAttribute('role')).toBe('listbox');
    expect(list.hidden).toBe(true);
  });

  it('opens on ArrowDown with focus on the selected option', () => {
    const root = mount();
    const { voice, list } = parts(root);
    key(voice, 'ArrowDown');
    expect(list.hidden).toBe(false);
    expect(voice.getAttribute('aria-expanded')).toBe('true');
    const options = list.querySelectorAll('[role="option"]');
    expect(root.activeElement).toBe(options[0]);
    expect(options[0]?.getAttribute('aria-selected')).toBe('true');
  });

  it('chooses with ArrowDown then Enter, and sends the voice message', () => {
    const root = mount();
    const { voice, list } = parts(root);
    key(voice, 'Enter');
    key(list, 'ArrowDown');
    key(list, 'Enter');

    expect(list.hidden).toBe(true);
    expect(root.activeElement).toBe(voice);
    expect(voice.textContent).toContain('Male voice');
    // Its own message: choosing a voice does not resend the pair, which would
    // reopen a running capture for nothing.
    expect(sendMessage).toHaveBeenCalledWith({
      to: 'worker',
      type: 'voice',
      patch: { gender: 'male' },
      persist: true,
    });
    expect(sendMessage).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'settings' }));
  });

  it('closes on Escape without choosing, and gives focus back', () => {
    const root = mount();
    const { voice, list } = parts(root);
    key(voice, 'ArrowDown');
    key(list, 'ArrowDown');
    key(list, 'Escape');
    expect(list.hidden).toBe(true);
    expect(root.activeElement).toBe(voice);
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('hands Tab back to the button, so the browser moves on from there', () => {
    // The list sits in the layer ahead of the panel; a Tab left to run from
    // the hidden option would land on the panel's first control instead.
    const root = mount();
    const { voice, list } = parts(root);
    key(voice, 'ArrowDown');
    const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    list.dispatchEvent(tab);

    expect(list.hidden).toBe(true);
    expect(root.activeElement).toBe(voice);
    // Not prevented: the browser's own Tab still runs, now from the button.
    expect(tab.defaultPrevented).toBe(false);
  });

  it('closes on a press outside that the meeting page stops from bubbling', () => {
    const root = mount();
    const { voice, list } = parts(root);
    key(voice, 'ArrowDown');
    const pageButton = document.createElement('button');
    pageButton.addEventListener('pointerdown', (event) => event.stopPropagation());
    document.body.append(pageButton);

    pageButton.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));

    expect(list.hidden).toBe(true);
  });

  it('does not let its keys reach the meeting page', () => {
    const root = mount();
    const { voice } = parts(root);
    const pageHeard = vi.fn();
    document.addEventListener('keydown', pageHeard);
    key(voice, 'ArrowDown');
    document.removeEventListener('keydown', pageHeard);
    expect(pageHeard).not.toHaveBeenCalled();
    expect(root.activeElement?.getAttribute('role')).toBe('option');
  });

  it('shows the language pair as codes, named in full', () => {
    const root = mount();
    const pair = root.querySelector<HTMLButtonElement>('.controls .menu-button');
    expect(pair?.textContent).toContain('EN → VI');
    expect(pair?.getAttribute('aria-label')).toBe('Translate: English into Vietnamese');
  });

  it('sends the outbound switch through the same settings message', () => {
    const root = mount();
    const toggle = root.querySelector<HTMLButtonElement>('.switch');
    expect(toggle?.getAttribute('role')).toBe('switch');
    toggle?.click();
    expect(toggle?.getAttribute('aria-checked')).toBe('true');
    expect(sendMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'settings',
        languagePair: { source: 'en', target: 'vi' },
        outbound: true,
      }),
    );
  });
});
