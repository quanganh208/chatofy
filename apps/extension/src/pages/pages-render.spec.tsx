// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTranslator, en, vi as viMessages } from '@chatofy/i18n';
import {
  filledControls,
  grantMicrophone,
  SIGNED_IN,
  harness,
  installChrome,
  renderPage,
  settle,
  unmountPage,
  until,
} from './page-test-harness';

/**
 * The settings and welcome pages, rendered against a stubbed `chrome`.
 *
 * A fast loop under the screenshots taken from the built extension, not a
 * replacement for them: no box model here, so layout is a review item. What this
 * holds is what a refactor could drop silently — every control the popup's
 * settings pane offered still exists on the settings page, each screen-state
 * spends at most one filled control, a `#section` link opens its section, and the
 * welcome page offers no way past the recording notice other than acknowledging it.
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

const activeSection = () =>
  document.querySelector('[role=tabpanel][data-state=active] h1')?.textContent;

describe('the settings page', () => {
  it.each([
    ['#translation', ['context', 'outbound', 'swap-speakers']],
    ['#audio', ['mic-echo-cancellation', 'mic-noise-suppression', 'mic-auto-gain-control']],
    ['#sites', ['run-enabled', 'run-meet.google.com', 'run-zoom.us', 'run-facebook.com']],
    ['#account', ['credits', 'sign-out']],
    ['#about', ['update-how-to', 'update-reload']],
  ])('keeps every control the popup offered under %s', async (hash, ids) => {
    installChrome({ local: SIGNED_IN });
    await renderPage(settingsPage, hash);
    for (const id of ids) {
      // The context row shows a note instead of a picker while the list is empty.
      if (id === 'context') {
        expect(document.body.textContent).toContain(t('extension.options.noContexts'));
        continue;
      }
      expect(document.getElementById(id), id).not.toBeNull();
    }
    expect(filledControls().length).toBeLessThanOrEqual(1);
  });

  it.each([
    ['#translation', 'extension.options.translation'],
    ['#audio', 'extension.options.audio'],
    ['#sites', 'extension.options.sites'],
    ['#account', 'extension.options.account'],
    ['#appearance', 'extension.settings.appearance'],
    ['#about', 'extension.options.about'],
    ['', 'extension.options.translation'],
    ['#nonsense', 'extension.options.translation'],
  ] as const)('opens %s at its section', async (hash, title) => {
    installChrome({ local: SIGNED_IN });
    await renderPage(settingsPage, hash);
    expect(activeSection()).toBe(t(title));
  });

  it('follows a hash the popup sets on the open tab', async () => {
    installChrome({ local: SIGNED_IN });
    await renderPage(settingsPage);
    act(() => {
      history.replaceState(null, '', '/page.html#sites');
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect(activeSection()).toBe(t('extension.options.sites'));
  });

  it('offers the language pair and the voice', async () => {
    installChrome({ local: SIGNED_IN });
    await renderPage(settingsPage, '#translation');
    expect(document.body.textContent).toContain(t('extension.languagePair.me'));
    expect(document.body.textContent).toContain(t('extension.languagePair.other'));
    await unmountPage();
    await renderPage(settingsPage, '#audio');
    // The voice the meeting is read in: its read-aloud switch and its sample.
    expect(document.getElementById('meeting-speak')).not.toBeNull();
    expect(document.getElementById('meeting-sample')).not.toBeNull();
  });

  /**
   * The mic switches travel to the worker with the other worker-owned settings,
   * so a running capture reopens with them — and the message carries what the
   * overlay stored meanwhile, not the copy the page opened with.
   */
  it('sends a mic switch to the worker, keeping what the overlay stored', async () => {
    installChrome({ local: SIGNED_IN });
    await renderPage(settingsPage, '#audio');
    await act(() =>
      chrome.storage.local.set({ 'chatofy.settings': { outbound: true, reportMetrics: true } }),
    );
    await settle();
    act(() => document.getElementById('mic-echo-cancellation')!.click());
    const settings = harness.sent.filter((m) => m.type === 'settings');
    expect(settings).toHaveLength(1);
    expect(settings[0]).toMatchObject({
      to: 'worker',
      type: 'settings',
      outbound: true,
      micProcessing: { echoCancellation: false, noiseSuppression: true, autoGainControl: true },
    });
    // Through the worker, never written from here.
    expect(harness.local['chatofy.settings']).toEqual({ outbound: true, reportMetrics: true });
  });

  /**
   * The grant is given on the grant page, in another tab, while this page stays
   * open on the switch that needed it. The warning must go when it is answered,
   * not when the page is next reloaded.
   */
  it('drops the microphone warning once the grant is given elsewhere', async () => {
    const outboundOn = {
      ...SIGNED_IN,
      'chatofy.settings': { outbound: true, reportMetrics: true },
    };
    installChrome({ local: outboundOn, permission: 'prompt' });
    await renderPage(settingsPage, '#translation');
    await until(() => document.getElementById('mic-allow') !== null);

    act(() => grantMicrophone('granted'));
    await until(() => document.getElementById('mic-allow') === null);

    // And on coming back to the tab, for a browser that fires no `change`.
    grantMicrophone('denied', { fireChange: false });
    expect(document.getElementById('mic-allow')).toBeNull();
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await until(() => document.getElementById('mic-allow') !== null);
  });

  it('opens one grant page for two presses of Allow microphone', async () => {
    const outboundOn = {
      ...SIGNED_IN,
      'chatofy.settings': { outbound: true, reportMetrics: true },
    };
    installChrome({ local: outboundOn, permission: 'prompt' });
    await renderPage(settingsPage, '#translation');
    await until(() => document.getElementById('mic-allow') !== null);

    act(() => {
      document.getElementById('mic-allow')!.click();
      document.getElementById('mic-allow')!.click();
    });
    await settle();

    expect(harness.opened.filter((url) => url.endsWith('/microphone.html'))).toHaveLength(1);
  });

  it('sends a language pair change to the worker rather than writing it', async () => {
    installChrome({ local: SIGNED_IN });
    await renderPage(settingsPage, '#translation');
    act(() => document.getElementById('swap-speakers')!.click());
    expect(harness.sent.filter((m) => m.type === 'settings')[0]).toMatchObject({
      languagePair: { source: 'vi', target: 'en' },
    });
  });

  it('asks who speaks what, spells out both directions, and puts the user’s leg right under', async () => {
    installChrome({ local: SIGNED_IN, permission: 'prompt' });
    await renderPage(settingsPage, '#translation');
    const rows = [...document.querySelectorAll('[role=combobox]')]
      .slice(0, 2)
      .map((el) => el.getAttribute('aria-label'));
    expect(rows).toEqual([t('extension.languagePair.me'), t('extension.languagePair.other')]);
    const inbound = document.getElementById('direction-inbound');
    const outboundLine = document.getElementById('direction-outbound');
    expect(inbound?.textContent).toBe('They speak English → you read Vietnamese');
    expect(outboundLine?.textContent).toBe('You speak Vietnamese → not translated (off)');

    const outbound = document.getElementById('outbound')!;
    // The switch follows the lines, and the AI Context follows the switch.
    expect(
      outboundLine!.compareDocumentPosition(outbound) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    act(() => outbound.click());
    expect(harness.sent.filter((m) => m.type === 'settings')[0]).toMatchObject({ outbound: true });
    expect(outboundLine?.textContent).toBe('You speak Vietnamese → they hear English');
    expect(document.getElementById('mic-allow')).not.toBeNull();
    expect(filledControls()).toHaveLength(0);
  });

  it('keeps the voice the others hear under Audio, offered once the user’s leg is on', async () => {
    installChrome({ local: SIGNED_IN });
    await renderPage(settingsPage, '#audio');
    expect(document.getElementById('outbound')).toBeNull();
    expect(document.getElementById('outbound-voice-off')?.textContent).toBe(
      t('extension.settings.outboundVoiceOff'),
    );
  });

  it('writes a platform switch to its own store, not to the worker', async () => {
    installChrome({ local: SIGNED_IN });
    await renderPage(settingsPage, '#sites');
    act(() => document.getElementById('run-zoom.us')!.click());
    expect(harness.local['chatofy.sites']).toEqual({ enabled: true, disabledSites: ['zoom.us'] });
    expect(harness.sent.some((m) => m.type === 'settings')).toBe(false);
  });

  it('signs out by ending the session and stopping a running capture', async () => {
    installChrome({ local: { ...SIGNED_IN, 'chatofy.refreshToken': 'r-token' } });
    await renderPage(settingsPage, '#account');
    act(() => document.getElementById('sign-out')!.click());
    await until(() => harness.sent.some((m) => m.type === 'stop'));
    expect(harness.local['chatofy.accessToken']).toBeUndefined();
    expect(harness.local['chatofy.refreshToken']).toBeUndefined();
    await until(() => document.getElementById('sign-in-open-web') !== null);
  });
});

const welcomePage = async () => {
  const { WelcomePage } = await import('../../entrypoints/welcome/welcome-page');
  return <WelcomePage />;
};

describe('the welcome page', () => {
  it('opens at the notice and records it only when acknowledged', async () => {
    installChrome();
    await renderPage(welcomePage);
    const acknowledge = document.getElementById('consent-ok');
    expect(acknowledge?.textContent).toBe(t('extension.consent.acknowledge'));
    expect(document.body.textContent).toContain(t('extension.consent.recordsAudio'));
    expect(document.body.textContent).not.toContain(t('extension.welcome.skip'));
    expect(document.body.textContent).not.toContain(t('extension.welcome.back'));
    expect(filledControls()).toHaveLength(1);
    expect(harness.local['chatofy.recordingNoticeSeen']).toBeUndefined();

    act(() => acknowledge!.click());
    await until(() => document.getElementById('sign-in-open-web') !== null);
    expect(harness.local['chatofy.recordingNoticeSeen']).toBe(true);
    expect(location.hash).toBe('#signIn');
  });

  it('sends a hash past a missing account back to the sign-in step', async () => {
    installChrome({ local: { 'chatofy.recordingNoticeSeen': true } });
    await renderPage(welcomePage, '#defaults');
    await until(() => document.getElementById('sign-in-open-web') !== null);
    expect(document.getElementById('welcome-finish')).toBeNull();
  });

  it('moves on by itself when the worker stores the session', async () => {
    installChrome({ local: { 'chatofy.recordingNoticeSeen': true }, permission: 'prompt' });
    await renderPage(welcomePage, '#signIn');
    await until(() => document.getElementById('sign-in-open-web') !== null);
    await act(() => chrome.storage.local.set({ 'chatofy.accessToken': 'a.fresh.token' }));
    await until(() => document.getElementById('mic-allow') !== null);
    expect(location.hash).toBe('#microphone');
  });

  it('asks the two language questions on the defaults step, with both directions', async () => {
    installChrome({
      local: { ...SIGNED_IN, 'chatofy.setupOptionalSteps': ['microphone'] },
      languages: ['vi-VN'],
    });
    await renderPage(welcomePage, '#defaults');
    await until(() => document.getElementById('welcome-finish') !== null);
    const tvi = createTranslator(viMessages);
    const rows = [...document.querySelectorAll('[role=combobox]')].map((el) =>
      el.getAttribute('aria-label'),
    );
    expect(rows).toEqual([
      tvi('extension.welcome.meQuestion'),
      tvi('extension.welcome.otherQuestion'),
    ]);
    expect(document.querySelectorAll('[role=combobox]')[0]?.textContent).toBe('Tiếng Việt');
    expect(document.getElementById('direction-inbound')?.textContent).toBe(
      'Họ nói tiếng Anh → bạn đọc tiếng Việt',
    );
    expect(document.getElementById('direction-outbound')?.textContent).toBe(
      tvi('extension.languagePair.outboundOff', { from: 'tiếng Việt' }),
    );
    expect(filledControls()).toHaveLength(1);
  });

  it('clears a named voice when the defaults step changes the gender', async () => {
    // The token wins at the server, so changing only the gender would leave the
    // chosen voice speaking while the control showed the other one.
    installChrome({
      local: { ...SIGNED_IN, 'chatofy.setupOptionalSteps': ['microphone'] },
      account: { voices: { vi: { voice: 'vi-2', gender: 'female' } } },
    });
    await renderPage(welcomePage, '#defaults');
    await until(() => document.getElementById('welcome-finish') !== null);
    const male = [...document.querySelectorAll<HTMLElement>('[role=radio]')].find(
      (el) => el.textContent === t('extension.settings.voiceMale'),
    );
    await until(() => male?.hasAttribute('disabled') === false);
    act(() => male!.click());
    await until(() => harness.patches.some((entry) => entry.method === 'PATCH'));
    expect(harness.patches.find((entry) => entry.method === 'PATCH')?.patch).toEqual({
      voices: { vi: { voice: null, gender: 'male' } },
    });
  });

  it('records a skipped microphone step and moves on to the defaults', async () => {
    installChrome({ local: SIGNED_IN, permission: 'prompt' });
    await renderPage(welcomePage);
    expect(document.getElementById('mic-allow')).not.toBeNull();
    act(() => document.getElementById('welcome-skip')!.click());
    await until(() => document.getElementById('welcome-finish') !== null);
    expect(harness.local['chatofy.setupOptionalSteps']).toEqual(['microphone']);
  });
});
