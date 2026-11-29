// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTranslator, en, vi as viMessages } from '@chatofy/i18n';
import {
  SIGNED_IN,
  emit,
  filledControls,
  harness,
  installChrome,
  mouse,
  renderPage,
  settle,
  unmountPage,
  until,
} from './page-test-harness';

/**
 * The account half of the settings page: the web sign-in, the AI Context picker,
 * the credits block, and the page in Vietnamese.
 *
 * The popup used to hold all four and its spec covered them; the popup no longer
 * renders any of them, so the coverage moved here with the panes.
 */

vi.setConfig({ testTimeout: 20_000 });

const t = createTranslator(en);

beforeEach(() => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
});

// `fetch` stays stubbed between tests: the next `installChrome` replaces it, and a
// request a page started on its way out must not reach the real network.
afterEach(async () => {
  await unmountPage();
});

const settingsPage = async () => {
  const { SettingsPane } = await import('./settings-pane');
  return <SettingsPane />;
};

const NOTICE_ONLY = { 'chatofy.recordingNoticeSeen': true };
const pending = (age: number) => ({
  pendingWebSignIn: { verifier: 'a-pending-verifier', createdAt: Date.now() - age },
});

describe('the web sign-in', () => {
  /** Sign-in happens on the web app: one way there, and no form. */
  it('starts a handshake and opens its page', async () => {
    installChrome({ local: NOTICE_ONLY });
    await renderPage(settingsPage, '#account');
    const pane = document.getElementById('sign-in')!;
    expect(pane.querySelector('input')).toBeNull();
    expect(pane.querySelectorAll('button')).toHaveLength(1);

    act(() => document.getElementById('sign-in-open-web')!.click());
    await until(() => harness.opened.length > 0);

    const started = harness.session.pendingWebSignIn as { verifier: string };
    expect(started.verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const url = new URL(harness.opened[0]!);
    expect(url.pathname).toBe('/extension/connect');
    expect(url.searchParams.get('challenge')).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(document.getElementById('sign-in-waiting')?.textContent).toBe(
      t('extension.signIn.waiting'),
    );
  });

  it('waits on a sign-in started earlier, and can reopen or cancel it', async () => {
    installChrome({ local: NOTICE_ONLY, session: pending(30_000) });
    await renderPage(settingsPage, '#account');
    expect(document.getElementById('sign-in-waiting')).not.toBeNull();
    expect(document.getElementById('sign-in-open-web')).toBeNull();

    act(() => document.getElementById('sign-in-reopen')!.click());
    await until(() => harness.opened.length > 0);
    // The same handshake: the tab already open and the one opened now can both finish it.
    expect((harness.session.pendingWebSignIn as { verifier: string }).verifier).toBe(
      'a-pending-verifier',
    );
    expect(new URL(harness.opened[0]!).pathname).toBe('/extension/connect');

    act(() => document.getElementById('sign-in-cancel')!.click());
    await settle();
    expect(harness.session.pendingWebSignIn).toBeUndefined();
    expect(document.getElementById('sign-in-open-web')).not.toBeNull();
  });

  it('offers a fresh start when the earlier sign-in is too old to finish', async () => {
    installChrome({ local: NOTICE_ONLY, session: pending(11 * 60 * 1000) });
    await renderPage(settingsPage, '#account');
    expect(document.getElementById('sign-in-waiting')).toBeNull();
    expect(document.getElementById('sign-in-open-web')).not.toBeNull();
  });

  /** One filled control on the way in, and none while the job is on the web page. */
  it('spends at most one accent on the sign-in pane', async () => {
    installChrome({ local: NOTICE_ONLY });
    await renderPage(settingsPage, '#account');
    expect(filledControls(document.getElementById('sign-in')!)).toHaveLength(1);
    await unmountPage();

    installChrome({ local: NOTICE_ONLY, session: pending(0) });
    await renderPage(settingsPage, '#account');
    expect(filledControls(document.getElementById('sign-in')!)).toHaveLength(0);
  });

  it('drops back to the single button when the worker ends the handshake', async () => {
    installChrome({ local: NOTICE_ONLY, session: pending(0) });
    await renderPage(settingsPage, '#account');
    expect(document.getElementById('sign-in-waiting')).not.toBeNull();
    // What the worker writes after a 401: the code was spent, nothing to wait on.
    act(() => emit({ pendingWebSignIn: { oldValue: {}, newValue: undefined } }, 'session'));
    await settle();
    expect(document.getElementById('sign-in-waiting')).toBeNull();
    expect(document.getElementById('sign-in-open-web')).not.toBeNull();
  });

  it('stays signed out when a refresh replaces a token that was already stored', async () => {
    installChrome({ local: NOTICE_ONLY });
    await renderPage(settingsPage, '#account');
    act(() =>
      emit(
        { 'chatofy.accessToken': { oldValue: 'an.old.token', newValue: 'a.renewed.token' } },
        'local',
      ),
    );
    await settle();
    expect(document.getElementById('sign-in-open-web')).not.toBeNull();
    expect(document.getElementById('sign-out')).toBeNull();
  });

  it('switches to the signed-in view when the worker stores a token', async () => {
    installChrome({ local: NOTICE_ONLY, session: pending(0) });
    await renderPage(settingsPage, '#account');
    await act(() => chrome.storage.local.set({ 'chatofy.accessToken': 'a.fresh.token' }));
    await until(() => document.getElementById('sign-out') !== null);
    expect(document.getElementById('sign-in')).toBeNull();
  });
});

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

describe('the AI Context picker', () => {
  it('says where contexts come from instead of showing an empty picker', async () => {
    installChrome({ local: SIGNED_IN, contexts: [] });
    await renderPage(settingsPage, '#translation');
    expect(document.getElementById('context')).toBeNull();
    expect(document.body.textContent).toContain(t('extension.options.noContexts'));
  });

  it('asks for a sign-in while signed out', async () => {
    installChrome({ local: NOTICE_ONLY });
    await renderPage(settingsPage, '#translation');
    expect(document.getElementById('context')).toBeNull();
    expect(document.body.textContent).toContain(t('extension.options.contextsSignIn'));
  });

  it('writes a chosen context to the account, never to this machine', async () => {
    installChrome({ local: SIGNED_IN, contexts: [CONTEXT] });
    await renderPage(settingsPage, '#translation');
    await until(() => document.getElementById('context') !== null);
    const trigger = document.getElementById('context');
    act(() => {
      mouse('pointerdown', trigger);
    });
    await settle();
    const option = [...document.querySelectorAll('[role="option"]')].find(
      (el) => el.textContent === 'Sprint planning',
    );
    expect(option).toBeDefined();
    // Radix fires a choice on pointer UP over the option, after moving onto it.
    act(() => {
      mouse('pointermove', option);
      mouse('pointerdown', option);
      mouse('pointerup', option);
    });
    await until(() => harness.patches.some((p) => p.method === 'PATCH'));

    expect(harness.local['chatofy.preferences']).toMatchObject({ contextId: CONTEXT.id });
    expect(harness.patches).toContainEqual({ method: 'PATCH', patch: { contextId: CONTEXT.id } });
    expect(harness.local['chatofy.settings']).toEqual(SIGNED_IN['chatofy.settings']);
  });

  it('reads as no context when the stored id is not in the library', async () => {
    installChrome({
      local: SIGNED_IN,
      contexts: [CONTEXT],
      account: { contextId: 'a5f3e2b1-1234-4a5b-8c9d-00000000dead' },
    });
    await renderPage(settingsPage, '#translation');
    await until(() => document.getElementById('context') !== null);
    expect(document.getElementById('context')?.textContent).toBe(t('extension.settings.noContext'));
  });
});

describe('the credits block', () => {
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
  const credits = () => document.getElementById('credits');

  it('shows the balance split, the plan and the newest rows, and sends buying to the web', async () => {
    installChrome({
      local: SIGNED_IN,
      balance,
      usage: Array.from({ length: 7 }, (_, index) => ({
        id: `entry-${index}`,
        at: '2026-11-09T10:00:00.000Z',
        kind: index === 0 ? 'grant' : 'translate',
        credits: index === 0 ? 250 : -1,
        conversationId: null,
        label: 'Translation',
      })),
    });
    await renderPage(settingsPage, '#account');
    await until(() => document.getElementById('credit-usage') !== null);
    const amount = (value: string) => t('common.billing.creditAmount', { credits: value });
    const text = credits()?.textContent ?? '';
    expect(text).toContain(t('common.billing.totalCredits'));
    expect(text).toContain(amount('2.5'));
    expect(text).toContain(t('extension.credits.plan', { plan: t('common.billing.planPro') }));
    // The Top up row says where buying happens; the readout does not repeat it.
    expect(text).not.toContain(t('common.billing.checkoutClosed'));
    const rows = document.querySelectorAll('#credit-usage li');
    expect(rows.length).toBe(5);
    expect(rows[0]?.textContent).toContain(`+${amount('250')}`);
    expect(rows[1]?.textContent).toContain(`−${t('common.billing.creditAmountOne')}`);
    // A readout: nothing in it is a control to press.
    expect(credits()?.querySelector('button, a, input')).toBeNull();
  });

  it('says why buying is closed for an account not let in to checkout', async () => {
    installChrome({ local: SIGNED_IN, balance: { ...balance, checkoutAllowed: false } });
    await renderPage(settingsPage, '#account');
    await until(() => (credits()?.textContent ?? '').includes(t('common.billing.checkoutClosed')));
  });

  it('reports a balance that failed to load and still renders the section', async () => {
    installChrome({ local: SIGNED_IN });
    await renderPage(settingsPage, '#account');
    await until(() => (credits()?.textContent ?? '').includes(t('extension.credits.loadFailed')));
    expect(document.getElementById('sign-out')).not.toBeNull();
  });
});

/** Vietnamese is the product's first audience; nothing English may be left where it was asked for. */
describe('in Vietnamese', () => {
  const tvi = createTranslator(viMessages);

  it('renders the settings in the browser language', async () => {
    installChrome({ local: SIGNED_IN, languages: ['vi-VN', 'en-US'] });
    await renderPage(settingsPage, '#audio');
    const audio = document.body.textContent ?? '';
    expect(audio).toContain(tvi('common.audio.echoCancellation'));
    expect(audio).toContain(tvi('extension.settings.outbound'));
    expect(audio).not.toContain(en['common.audio.echoCancellation']);
    expect(audio).not.toContain(en['extension.settings.outbound']);
    for (const key of ['extension.options.sites', 'extension.options.account'] as const) {
      expect(audio).toContain(tvi(key));
    }
    await unmountPage();
    await renderPage(settingsPage, '#account');
    await until(() => document.getElementById('sign-out') !== null);
    expect(document.getElementById('sign-out')?.textContent).toBe(tvi('common.auth.signOut'));
  });

  /** A language name is capitalised on its own and lower case inside a sentence. */
  it('writes language names in lower case inside the swap button name', async () => {
    installChrome({ local: SIGNED_IN, languages: ['vi'] });
    await renderPage(settingsPage, '#translation');
    const swapPrefix = tvi('extension.languagePair.swap').split('{')[0]!;
    const swap = [...document.querySelectorAll<HTMLButtonElement>('button[aria-label]')].find(
      (button) => button.getAttribute('aria-label')!.startsWith(swapPrefix),
    );
    const name = swap?.getAttribute('aria-label') ?? '';
    expect(name).toMatch(/tiếng (Việt|Anh|Trung)/);
    expect(name).not.toMatch(/Tiếng/);
  });

  it('renders the sign-in pane in the browser language', async () => {
    installChrome({ local: NOTICE_ONLY, languages: ['vi'] });
    await renderPage(settingsPage, '#account');
    const signIn = document.getElementById('sign-in')?.textContent ?? '';
    expect(signIn).toContain(tvi('extension.signIn.intro'));
    expect(signIn).toContain(tvi('extension.signIn.openWeb'));
  });
});
