// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTranslator, en } from '@chatofy/i18n';
import { defaultUserPreferences, type LanguageCode } from '@chatofy/types';
import {
  SIGNED_IN,
  harness,
  installChrome,
  mouse,
  renderPage,
  settle,
  unmountPage,
  until,
} from './page-test-harness';

/**
 * The pickers offer "Auto-detect" for what the other people speak, on web's
 * rule: only when the user's own language (the pair's target) is one the server
 * can identify (Vietnamese, English), and a pick it cannot honour is stored as a
 * declared pair instead. The user's own row never offers it.
 */

vi.setConfig({ testTimeout: 20_000 });

const t = createTranslator(en);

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

/** A signed-in page whose account holds this extension pair. */
const withPair = (extension: { source: LanguageCode | 'detect'; target: LanguageCode }) => ({
  local: SIGNED_IN,
  account: {
    pairs: { ...defaultUserPreferences('en').pairs, extension },
  },
});

/** Opens one of the picker's selects — the other people's by default — and lists what it offers. */
async function openSourceOptions(row: 'me' | 'other' = 'other'): Promise<string[]> {
  await until(() => document.querySelectorAll('[role=combobox]').length >= 2);
  const trigger = document.querySelectorAll('[role=combobox]')[row === 'me' ? 0 : 1];
  act(() => {
    mouse('pointerdown', trigger);
  });
  await settle();
  return [...document.querySelectorAll('[role=option]')].map((el) => el.textContent ?? '');
}

describe('auto-detect in the settings picker', () => {
  it.each<LanguageCode>(['vi', 'en'])('is offered when the target is %s', async (target) => {
    installChrome(withPair({ source: target === 'vi' ? 'en' : 'vi', target }));
    await renderPage(settingsPage, '#translation');
    expect(await openSourceOptions()).toContain(t('extension.languagePair.autoDetect'));
  });

  it('is never offered for the user’s own language', async () => {
    installChrome(withPair({ source: 'en', target: 'vi' }));
    await renderPage(settingsPage, '#translation');
    expect(await openSourceOptions('me')).not.toContain(t('extension.languagePair.autoDetect'));
  });

  it('is not offered when the target is Chinese', async () => {
    installChrome(withPair({ source: 'vi', target: 'zh' }));
    await renderPage(settingsPage, '#translation');
    expect(await openSourceOptions()).not.toContain(t('extension.languagePair.autoDetect'));
  });

  it('sends a detect pair to the worker as it is', async () => {
    installChrome(withPair({ source: 'vi', target: 'en' }));
    await renderPage(settingsPage, '#translation');
    await openSourceOptions();
    const option = [...document.querySelectorAll('[role=option]')].find(
      (el) => el.textContent === t('extension.languagePair.autoDetect'),
    );
    act(() => {
      mouse('pointermove', option);
      mouse('pointerdown', option);
      mouse('pointerup', option);
    });
    await until(() => harness.sent.some((m) => m.type === 'settings'));
    expect(harness.sent.find((m) => m.type === 'settings')).toMatchObject({
      languagePair: { source: 'detect', target: 'en' },
    });
  });
});

describe('auto-detect in the popup picker', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it('names a chosen detect source in the other people’s row', async () => {
    installChrome({
      ...withPair({ source: 'detect', target: 'vi' }),
      tabs: [{ id: 1, url: 'https://meet.google.com/abc-defg-hij' }],
    });
    document.body.innerHTML = '<div id="app"></div>';
    vi.resetModules();
    await act(async () => {
      await import('../../entrypoints/popup/main');
    });
    await until(() => document.querySelectorAll('[role=combobox]').length >= 2);
    await settle();
    const source = document.querySelectorAll('[role=combobox]')[1];
    expect(source?.textContent).toBe(t('extension.languagePair.autoDetect'));
    expect(await openSourceOptions()).toContain(t('extension.languagePair.autoDetect'));
  });
});
