// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SIGNED_IN,
  emit,
  filledControls,
  harness,
  installChrome,
  renderPage,
  settle,
  unmountPage,
  until,
} from './page-test-harness';

/**
 * Settings › Display: the overlay's look on this machine. What it shows from the
 * stored value, that every control writes the local key and nothing else, and
 * that a change made elsewhere — the overlay's size buttons — shows up here.
 */

vi.setConfig({ testTimeout: 20_000 });

const KEY = 'chatofy.overlayDisplay';

beforeEach(() => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(async () => {
  await unmountPage();
});

const settingsPage = async () => {
  const { SettingsPane } = await import('./settings-pane');
  return <SettingsPane />;
};

const panel = () => document.querySelector<HTMLElement>('[role=tabpanel][data-state=active]')!;
const switchFor = (id: string) => document.getElementById(id) as HTMLButtonElement;
const segments = (group: string) => [
  ...panel().querySelectorAll<HTMLElement>(
    `[aria-label="${group}"] [data-slot=segmented-control-item]`,
  ),
];
const segment = (group: string, name: string) =>
  segments(group).find((button) => button.textContent?.includes(name))!;
const stored = () => harness.local[KEY] as Record<string, unknown> | undefined;

describe('Settings › Display', () => {
  it('shows the overlay as it always was when nothing is stored', async () => {
    installChrome({ local: SIGNED_IN });
    await renderPage(settingsPage, '#display');
    expect(panel().querySelector('h1')?.textContent).toBe('Display');
    expect(panel().textContent).toContain('Saved in this browser only.');
    expect(segment('Text size', 'Medium').getAttribute('data-state')).toBe('on');
    expect(switchFor('display-translation-only').getAttribute('aria-checked')).toBe('false');
    expect(switchFor('display-speaker-labels').getAttribute('aria-checked')).toBe('true');
    expect(switchFor('display-timestamps').getAttribute('aria-checked')).toBe('false');
    expect(segment('Newest line', 'At the bottom').getAttribute('data-state')).toBe('on');
    expect(panel().querySelector('[role=slider]')?.getAttribute('aria-valuenow')).toBe('0.94');
    expect(panel().textContent).toContain('94%');
    // Nothing was written by opening the page.
    expect(stored()).toBeUndefined();
  });

  it('names each size in words, not only by its letter', async () => {
    installChrome({ local: SIGNED_IN });
    await renderPage(settingsPage, '#display');
    const sizes = segments('Text size');
    expect(sizes.map((button) => button.querySelector('.sr-only')?.textContent)).toEqual([
      'Small',
      'Medium',
      'Large',
      'Extra large',
    ]);
  });

  it('writes each change to this browser, never to the account', async () => {
    installChrome({ local: SIGNED_IN });
    await renderPage(settingsPage, '#display');

    act(() => segment('Text size', 'Extra large').click());
    await until(() => stored()?.textSize === 'xl');
    act(() => switchFor('display-translation-only').click());
    await until(() => stored()?.translationOnly === true);
    act(() => switchFor('display-speaker-labels').click());
    await until(() => stored()?.speakerLabels === false);
    act(() => switchFor('display-timestamps').click());
    await until(() => stored()?.timestamps === true);
    act(() => segment('Newest line', 'At the top').click());
    await until(() => stored()?.order === 'newestTop');

    expect(stored()).toEqual({
      textSize: 'xl',
      translationOnly: true,
      speakerLabels: false,
      timestamps: true,
      order: 'newestTop',
      backgroundOpacity: 0.94,
    });
    expect(harness.patches.filter((entry) => entry.method === 'PATCH')).toEqual([]);
    // Not the worker's settings message, which would reopen a running capture.
    expect(harness.sent.filter((message) => message.type === 'settings')).toEqual([]);
  });

  it('moves the opacity by keyboard and writes it once released', async () => {
    installChrome({ local: SIGNED_IN });
    await renderPage(settingsPage, '#display');
    const thumb = panel().querySelector<HTMLElement>('[role=slider]')!;
    act(() => {
      thumb.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    });
    await until(() => stored()?.backgroundOpacity === 0.96);
    expect(panel().textContent).toContain('96%');
  });

  /** The floor is the slider's own minimum, so no position reaches below it. */
  it('cannot go below the contrast floor', async () => {
    installChrome({ local: { ...SIGNED_IN, [KEY]: { backgroundOpacity: 0.82 } } });
    await renderPage(settingsPage, '#display');
    const thumb = panel().querySelector<HTMLElement>('[role=slider]')!;
    expect(thumb.getAttribute('aria-valuemin')).toBe('0.82');
    act(() => {
      thumb.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    });
    await settle();
    expect(thumb.getAttribute('aria-valuenow')).toBe('0.82');
  });

  it('follows a change made from the overlay', async () => {
    installChrome({ local: { ...SIGNED_IN, [KEY]: { textSize: 'md' } } });
    await renderPage(settingsPage, '#display');
    act(() => emit({ [KEY]: { newValue: { textSize: 'lg', timestamps: true } } }, 'local'));
    await settle();
    expect(segment('Text size', 'Large').getAttribute('data-state')).toBe('on');
    expect(switchFor('display-timestamps').getAttribute('aria-checked')).toBe('true');
  });

  /** Every control here is a readout of a state; the screen spends no accent. */
  it('fills no control with the accent', async () => {
    installChrome({ local: SIGNED_IN });
    await renderPage(settingsPage, '#display');
    act(() => switchFor('display-timestamps').click());
    await settle();
    expect(filledControls(panel())).toEqual([]);
  });
});
