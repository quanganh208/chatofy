// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { destroyTrackedOverlays, trackOverlay } from './overlay-test-support';
import type { TtsVoiceCatalog } from '@chatofy/types';
import { Overlay } from '../entrypoints/content/overlay';
import { placeOver } from '../entrypoints/content/overlay-popover';
import { t } from './i18n';
import type { CaptureVoice, OverlayState } from './messages';
import { voiceMenuOptions, voiceMenuValue, voicePatchOf } from './overlay-voice-options';

/**
 * The overlay's quick settings panel on the built DOM: how it opens and closes from the
 * keyboard, and that each control sends the one message it should — a voice
 * change to the worker with the pair target named, a display change to the
 * local store — and nothing that would reopen a running capture.
 */

const CATALOG: TtsVoiceCatalog = {
  voices: [
    { token: 'vi-1', label: 'Hoài My', gender: 'female' },
    { token: 'vi-2', label: 'Nam Minh', gender: 'male' },
  ],
};

let voicesAnswer: unknown = CATALOG;
const stored = new Map<string, unknown>();
const sendMessage = vi.fn((message: { type?: string }) =>
  Promise.resolve(message.type === 'voices' ? voicesAnswer : undefined),
);
vi.stubGlobal('chrome', {
  runtime: { sendMessage },
  storage: {
    local: {
      get: (key: string) => Promise.resolve(stored.has(key) ? { [key]: stored.get(key) } : {}),
      set: (items: Record<string, unknown>) => {
        for (const [key, value] of Object.entries(items)) stored.set(key, value);
        return Promise.resolve();
      },
    },
    onChanged: { addListener: () => {}, removeListener: () => {} },
  },
});

const VOICE: CaptureVoice = { speak: true, gender: 'female', speed: 1, volume: 1 };

function mount(voice: CaptureVoice = VOICE, settings = true) {
  const spy = vi.spyOn(Element.prototype, 'attachShadow');
  const overlay = trackOverlay(new Overlay());
  const root = spy.mock.results[0]?.value as ShadowRoot | undefined;
  spy.mockRestore();
  if (!root) throw new Error('the overlay attached no shadow root');
  const state: OverlayState = {
    capturing: true,
    lines: [],
    outbound: 'off',
    errors: {},
    ...(settings
      ? { settings: { languagePair: { source: 'en', target: 'vi' }, voice, outbound: false } }
      : {}),
  };
  overlay.render(state);
  const button = root.querySelector<HTMLButtonElement>('.quick-button');
  const panel = root.getElementById('quick-panel');
  if (!button || !panel) throw new Error('no quick settings');
  return { overlay, root, button, panel, state };
}

const key = (target: Element, name: string, init: KeyboardEventInit = {}) => {
  const event = new KeyboardEvent('keydown', {
    key: name,
    bubbles: true,
    cancelable: true,
    ...init,
  });
  target.dispatchEvent(event);
  return event;
};

/** The worker messages of one type, without the `to`. */
const sent = (type: string) =>
  sendMessage.mock.calls
    .map(([message]) => message as Record<string, unknown>)
    .filter((message) => message.type === type);

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  sendMessage.mockClear();
  stored.clear();
  voicesAnswer = CATALOG;
});
afterEach(() => {
  destroyTrackedOverlays();
  document.body.replaceChildren();
});

describe('the quick settings button', () => {
  it('replaces the gender menu, named in product vocabulary', () => {
    const { root, button, panel } = mount();
    expect(button.getAttribute('aria-label')).toBe(t('extension.overlay.quickSettings'));
    expect(button.getAttribute('aria-haspopup')).toBe('dialog');
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(panel.getAttribute('role')).toBe('dialog');
    expect(panel.hidden).toBe(true);
    // The footer holds this and no other menu button: the pair menu is the
    // directions row under the title bar.
    expect(root.querySelectorAll('.controls .menu-button')).toHaveLength(1);
    expect(root.querySelectorAll('.menu-button.directions')).toHaveLength(1);
    expect(root.textContent).not.toContain(t('extension.overlay.voiceFemale'));
  });

  it('is an icon button with a name, not a bare ellipsis', () => {
    const { button } = mount();
    expect(button.textContent).toBe('');
    expect(button.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    expect(button.title).toBe(t('extension.overlay.quickSettings'));
  });

  it('opens over the footer, on its inner right edge, clear of the row', () => {
    const width = vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(1280);
    const height = vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(720);
    try {
      const frame = document.createElement('div');
      frame.style.paddingRight = '12px';
      frame.getBoundingClientRect = () =>
        ({ top: 620, bottom: 700, left: 905, right: 1263 }) as DOMRect;
      const element = document.createElement('div');
      Object.defineProperty(element, 'offsetWidth', { value: 264 });
      Object.defineProperty(element, 'offsetHeight', { value: 240 });
      document.body.append(frame, element);

      placeOver(frame, element);
      expect(element.style.left).toBe(`${1263 - 12 - 264}px`);
      expect(element.style.top).toBe(`${620 - 8 - 240}px`);

      // A narrow viewport keeps it inside, whatever the frame says.
      width.mockReturnValue(200);
      placeOver(frame, element);
      expect(element.style.left).toBe('4px');
    } finally {
      width.mockRestore();
      height.mockRestore();
    }
  });

  it('waits for the stored settings before it opens', () => {
    const { button, panel } = mount(VOICE, false);
    expect(button.disabled).toBe(true);
    button.click();
    expect(panel.hidden).toBe(true);
  });

  it('opens on ArrowDown with focus on its first control, and closes on Escape', () => {
    const { root, button, panel } = mount();
    key(button, 'ArrowDown');
    expect(panel.hidden).toBe(false);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(root.activeElement?.getAttribute('role')).toBe('switch');

    key(root.activeElement!, 'Escape');
    expect(panel.hidden).toBe(true);
    expect(root.activeElement).toBe(button);
  });

  it('hands Tab off either end back to the button', () => {
    const { root, button, panel } = mount();
    button.click();
    const last = panel.querySelector<HTMLButtonElement>('.quick-link')!;
    last.focus();
    const forward = key(last, 'Tab');
    expect(panel.hidden).toBe(true);
    expect(root.activeElement).toBe(button);
    expect(forward.defaultPrevented).toBe(false);

    button.click();
    const back = key(root.activeElement!, 'Tab', { shiftKey: true });
    expect(panel.hidden).toBe(true);
    expect(root.activeElement).toBe(button);
    expect(back.defaultPrevented).toBe(true);
  });

  it('closes on a press on the page, but not in a list opened from it', () => {
    const { root, button, panel } = mount();
    button.click();
    const voiceButton = panel.querySelector<HTMLButtonElement>('.quick-row .menu-button')!;
    voiceButton.click();
    const list = root.getElementById(voiceButton.getAttribute('aria-controls')!)!;
    list.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
    expect(panel.hidden).toBe(false);

    const page = document.createElement('button');
    page.addEventListener('pointerdown', (event) => event.stopPropagation());
    document.body.append(page);
    page.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
    expect(panel.hidden).toBe(true);
    expect(list.hidden).toBe(true);
  });

  it('closes with the rest of the footer when the overlay collapses', () => {
    const { root, button, panel } = mount();
    button.click();
    root.querySelector<HTMLButtonElement>('.collapse')!.click();
    expect(panel.hidden).toBe(true);
  });
});

describe('each quick setting', () => {
  it('turns read-aloud off for the pair target, kept, and hides how it would be read', () => {
    const { button, panel } = mount();
    button.click();
    const speak = panel.querySelector<HTMLButtonElement>('[role="switch"]')!;
    speak.click();
    expect(sent('voice')).toEqual([
      { to: 'worker', type: 'voice', patch: { speak: false }, persist: true, language: 'vi' },
    ]);
    expect(speak.getAttribute('aria-checked')).toBe('false');
    const shown = [...panel.querySelectorAll<HTMLElement>('.quick-row')].filter((r) => !r.hidden);
    // Only the text size is left: voice, speed and volume go with read-aloud.
    expect(shown).toHaveLength(1);
    // A voice change is never a settings message, which reopens a capture.
    expect(sent('settings')).toHaveLength(0);
  });

  it('lists both defaults and the catalog, and sends a chosen voice with its gender', async () => {
    const { root, button, panel } = mount();
    button.click();
    await flush();
    expect(sent('voices')).toEqual([{ to: 'worker', type: 'voices', language: 'vi' }]);
    const voiceButton = panel.querySelector<HTMLButtonElement>('.quick-row .menu-button')!;
    key(voiceButton, 'ArrowDown');
    const list = root.getElementById(voiceButton.getAttribute('aria-controls')!)!;
    const labels = [...list.querySelectorAll('[role="option"] span:last-child')].map(
      (option) => option.textContent,
    );
    expect(labels).toEqual([
      t('extension.settings.voiceDefaultGender', { gender: t('extension.settings.voiceFemale') }),
      t('extension.settings.voiceDefaultGender', { gender: t('extension.settings.voiceMale') }),
      'Hoài My',
      'Nam Minh',
    ]);
    key(list, 'End');
    key(list, 'Enter');
    expect(sent('voice').at(-1)).toEqual({
      to: 'worker',
      type: 'voice',
      patch: { voice: 'vi-2', gender: 'male' },
      persist: true,
      language: 'vi',
    });
    expect(voiceButton.textContent).toContain('Nam Minh');
    expect(root.activeElement).toBe(voiceButton);
  });

  it('asks for a catalog once per language', async () => {
    const { button } = mount();
    button.click();
    await flush();
    button.click();
    button.click();
    await flush();
    expect(sent('voices')).toHaveLength(1);
  });

  it('shows only the two defaults when the catalog cannot be had, and asks again next time', async () => {
    voicesAnswer = null;
    const { root, button, panel } = mount({ ...VOICE, voice: 'vi-2', gender: 'male' });
    button.click();
    await flush();
    const voiceButton = panel.querySelector<HTMLButtonElement>('.quick-row .menu-button')!;
    const list = root.getElementById(voiceButton.getAttribute('aria-controls')!)!;
    expect(list.querySelectorAll('[role="option"]')).toHaveLength(2);
    // A stored token nothing lists shows the voice the server speaks for it.
    expect(voiceButton.getAttribute('aria-label')).toBe(
      `${t('extension.overlay.voice')}: ${t('extension.settings.voiceDefaultGender', {
        gender: t('extension.settings.voiceMale'),
      })}`,
    );
    button.click();
    button.click();
    await flush();
    expect(sent('voices')).toHaveLength(2);
  });

  it('hides speed only when the catalog says the engine cannot change it', async () => {
    voicesAnswer = { ...CATALOG, speedAdjustable: false };
    const { button, panel } = mount();
    const speedRow = () => panel.querySelectorAll<HTMLElement>('.quick-row')[1]!;
    expect(speedRow().hidden).toBe(false);
    button.click();
    await flush();
    expect(speedRow().hidden).toBe(true);
  });

  it('offers the six speeds and shows an off-grid rate as the nearest', () => {
    const { root, button, panel } = mount({ ...VOICE, speed: 0.9 });
    button.click();
    const speedButton = panel.querySelectorAll<HTMLButtonElement>('.quick-row .menu-button')[1]!;
    const list = root.getElementById(speedButton.getAttribute('aria-controls')!)!;
    expect(list.querySelectorAll('[role="option"]')).toHaveLength(6);
    expect(speedButton.textContent).toContain('1×');
    key(speedButton, 'ArrowDown');
    key(list, 'End');
    key(list, 'Enter');
    expect(sent('voice').at(-1)).toMatchObject({ patch: { speed: 2 }, persist: true });
  });

  it('sends a dragged volume live and keeps it once let go', () => {
    const { button, panel } = mount();
    button.click();
    const range = panel.querySelector<HTMLInputElement>('input[type="range"]')!;
    expect(range.value).toBe('100');
    range.value = '40';
    range.dispatchEvent(new Event('input', { bubbles: true }));
    range.value = '35';
    range.dispatchEvent(new Event('input', { bubbles: true }));
    range.dispatchEvent(new Event('change', { bubbles: true }));
    expect(sent('voice').map(({ patch, persist }) => [patch, persist])).toEqual([
      [{ volume: 0.4 }, false],
      [{ volume: 0.35 }, false],
      [{ volume: 0.35 }, true],
    ]);
    expect(panel.querySelector('.quick-readout')?.textContent).toBe('35%');
  });

  it('steps the text size in the local store, and does nothing past the largest', async () => {
    stored.set('chatofy.overlayDisplay', { textSize: 'lg' });
    const { button, panel } = mount();
    button.click();
    await flush();
    const [smaller, larger] = panel.querySelectorAll<HTMLButtonElement>('.quick-step');
    larger!.click();
    await flush();
    expect(stored.get('chatofy.overlayDisplay')).toMatchObject({ textSize: 'xl' });
    expect(larger!.disabled).toBe(true);
    expect(smaller!.disabled).toBe(false);

    larger!.click();
    await flush();
    expect(stored.get('chatofy.overlayDisplay')).toMatchObject({ textSize: 'xl' });
    // Display is local: nothing about it goes to the worker.
    expect(sent('voice')).toHaveLength(0);
    expect(sent('settings')).toHaveLength(0);
  });

  it('opens Settings at Audio through the worker, and closes', () => {
    const { root, button, panel } = mount();
    button.click();
    panel.querySelector<HTMLButtonElement>('.quick-link')!.click();
    expect(sent('openSettings')).toEqual([
      { to: 'worker', type: 'openSettings', section: 'audio' },
    ]);
    expect(panel.hidden).toBe(true);
    expect(root.activeElement).toBe(button);
  });

  it('keeps a change on screen through a render sent before the worker recorded it', () => {
    const { overlay, button, panel, state } = mount();
    button.click();
    const speak = panel.querySelector<HTMLButtonElement>('[role="switch"]')!;
    speak.click();
    // The transcript's next render still carries the old value.
    overlay.render(state);
    expect(speak.getAttribute('aria-checked')).toBe('false');
  });

  it('follows a voice changed elsewhere', () => {
    const { overlay, button, panel, state } = mount();
    overlay.render({
      ...state,
      settings: { ...state.settings!, voice: { ...VOICE, volume: 0.5 } },
    });
    button.click();
    expect(panel.querySelector<HTMLInputElement>('input[type="range"]')!.value).toBe('50');
  });

  it('is hidden with the footer while signed out', () => {
    const { overlay, button, panel, state } = mount();
    button.click();
    overlay.render({ ...state, capturing: false, signedIn: false });
    expect(panel.hidden).toBe(true);
  });
});

describe('the voice menu as data', () => {
  const label = (gender: string) => `default ${gender}`;

  it('round-trips each option to the patch Settings would write', () => {
    for (const option of voiceMenuOptions(CATALOG, label)) {
      const patch = voicePatchOf(option.value, CATALOG);
      expect(patch).not.toBeNull();
      expect(
        voiceMenuValue(CATALOG, { gender: patch!.gender!, voice: patch!.voice ?? undefined }),
      ).toBe(option.value);
    }
  });

  it('refuses a value no option carries', () => {
    expect(voicePatchOf('voice:gone', CATALOG)).toBeNull();
    expect(voicePatchOf('default:other', CATALOG)).toBeNull();
    expect(voicePatchOf('vi-1', CATALOG)).toBeNull();
  });
});
