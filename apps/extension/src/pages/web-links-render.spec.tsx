// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTranslator, en } from '@chatofy/i18n';
import { WEB_BASE_URL } from '../settings';
import {
  filledControls,
  harness,
  installChrome,
  renderPage,
  SIGNED_IN,
  unmountPage,
  until,
} from './page-test-harness';

/**
 * Every way out to the web, rendered: the Settings rows, the context link, Top up
 * and the popup footer. Each opens the address in `web-links.ts` in a new tab and
 * none of them is a filled control, so the pages' one-accent budget is untouched.
 */

vi.setConfig({ testTimeout: 20_000 });

const t = createTranslator(en);

beforeEach(() => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(async () => {
  await unmountPage();
  vi.unstubAllGlobals();
});

const settingsPage = async () => {
  const { SettingsPane } = await import('./settings-pane');
  return <SettingsPane />;
};

const click = (id: string) => {
  act(() => document.getElementById(id)?.click());
};

const CONTEXT = {
  id: 'a5f3e2b1-1234-4a5b-8c9d-000000000001',
  name: 'Sprint planning',
  topic: null,
  hotwords: [],
  glossary: [],
  style: null,
  glossaryId: null,
  linkedGlossaryId: null,
  linkedGlossaryName: null,
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const balance = {
  totalCredits: 2.5,
  planCredits: 0,
  topupCredits: 2.5,
  planResetsAt: null,
  plan: 'pro',
  proSource: 'polar',
  checkoutAllowed: true,
  rails: { polar: 'sandbox', sepay: 'unavailable' },
};

describe('Settings, On the web', () => {
  const ROWS: Array<[string, string, string]> = [
    ['web-aiContext', 'extension.web.aiContext', '/translate/one-way?settings=ai-context'],
    ['web-glossary', 'extension.web.glossary', '/glossary'],
    ['web-history', 'extension.web.history', '/history'],
    ['web-team', 'extension.web.team', '/translate/one-way?settings=team'],
    ['web-billing', 'extension.web.billing', '/translate/one-way?settings=billing'],
    ['web-profile', 'extension.web.profile', '/translate/one-way?settings=account'],
  ];

  it.each([
    ['signed in', SIGNED_IN],
    ['signed out', { 'chatofy.recordingNoticeSeen': true }],
  ])('lists every destination and opens each, %s', async (_state, local) => {
    installChrome({ local });
    await renderPage(settingsPage, '#web');
    for (const [id, label, path] of ROWS) {
      const button = document.getElementById(id);
      expect(button?.getAttribute('aria-label')).toBe(
        t('extension.web.opensInNewTab', { label: t(label as 'extension.web.aiContext') }),
      );
      expect(button?.querySelector('svg[aria-hidden=true]')).not.toBeNull();
      click(id);
      expect(harness.opened.at(-1)).toBe(`${WEB_BASE_URL}${path}`);
    }
    expect(harness.opened).toHaveLength(ROWS.length);
    expect(filledControls()).toHaveLength(0);
  });
});

describe('the AI Context row', () => {
  it('links to the web next to the picker and in the empty state', async () => {
    installChrome({ local: SIGNED_IN, contexts: [CONTEXT] });
    await renderPage(settingsPage, '#translation');
    await until(() => document.getElementById('context') !== null);
    expect(document.getElementById('contexts-on-web')?.textContent).toBe(
      t('extension.web.editContexts'),
    );
    click('contexts-on-web');
    expect(harness.opened).toEqual([`${WEB_BASE_URL}/translate/one-way?settings=ai-context`]);
  });

  it('offers the same link when there is nothing to pick', async () => {
    installChrome({ local: SIGNED_IN, contexts: [] });
    await renderPage(settingsPage, '#translation');
    await until(() => document.getElementById('contexts-on-web') !== null);
    expect(filledControls()).toHaveLength(0);
  });
});

describe('credits Top up', () => {
  it('opens billing on the web and stays out of the readout', async () => {
    installChrome({ local: SIGNED_IN, balance });
    await renderPage(settingsPage, '#account');
    await until(() => document.getElementById('credits-top-up') !== null);
    expect(document.getElementById('credits')?.querySelector('button')).toBeNull();
    click('credits-top-up');
    expect(harness.opened).toEqual([`${WEB_BASE_URL}/translate/one-way?settings=billing`]);
    expect(filledControls()).toHaveLength(0);
  });

  it('offers none while checkout is closed', async () => {
    installChrome({ local: SIGNED_IN, balance: { ...balance, checkoutAllowed: false } });
    await renderPage(settingsPage, '#account');
    await until(() =>
      (document.getElementById('credits')?.textContent ?? '').includes(
        t('common.billing.checkoutClosed'),
      ),
    );
    expect(document.getElementById('credits-top-up')).toBeNull();
  });
});

describe('the popup footer', () => {
  it('shows Settings and Open Chatofy web, and the second opens the web app', async () => {
    installChrome({ local: SIGNED_IN });
    await renderPage(async () => {
      const { PopupFooter } = await import('../../entrypoints/popup/popup-footer');
      return <PopupFooter apiBaseUrl={undefined} />;
    });
    expect(document.getElementById('open-settings')?.textContent).toBe(
      t('extension.popup.settings'),
    );
    expect(document.getElementById('open-web')?.textContent).toBe(t('extension.popup.openWeb'));
    click('open-web');
    expect(harness.opened).toEqual([`${WEB_BASE_URL}/translate/one-way`]);
    expect(filledControls()).toHaveLength(0);
  });
});
