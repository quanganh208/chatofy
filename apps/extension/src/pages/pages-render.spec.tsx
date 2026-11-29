// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTranslator, en } from '@chatofy/i18n';

/**
 * The settings and welcome pages, rendered against a stubbed `chrome`.
 *
 * A fast loop under the screenshots taken from the built extension, not a
 * replacement for them: no box model here, so layout is a review item. What this
 * holds is what a refactor could drop silently — every control the popup's
 * settings pane offered still exists on the settings page, each screen-state
 * spends at most one filled control, and the welcome page will not offer a way
 * past the recording notice other than acknowledging it.
 */

vi.setConfig({ testTimeout: 20_000 });

const t = createTranslator(en);
type Listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => void;

let local: Record<string, unknown> = {};
const listeners = new Set<Listener>();
const sent: Array<{ type: string }> = [];
let root: Root | undefined;

function installChrome(seed: Record<string, unknown>) {
  local = { ...seed };
  listeners.clear();
  sent.length = 0;
  const area = (store: () => Record<string, unknown>, name: string) => ({
    get: (key: string) => Promise.resolve({ [key]: store()[key] }),
    set: (values: Record<string, unknown>) => {
      const changes: Record<string, chrome.storage.StorageChange> = {};
      for (const [key, value] of Object.entries(values)) {
        changes[key] = { oldValue: store()[key], newValue: value };
        store()[key] = value;
      }
      for (const listener of listeners) listener(changes, name);
      return Promise.resolve();
    },
    remove: () => Promise.resolve(),
  });
  const session: Record<string, unknown> = {};
  (globalThis as Record<string, unknown>).chrome = {
    storage: {
      local: area(() => local, 'local'),
      session: area(() => session, 'session'),
      onChanged: {
        addListener: (listener: Listener) => listeners.add(listener),
        removeListener: (listener: Listener) => listeners.delete(listener),
      },
    },
    tabs: { create: () => Promise.resolve({}) },
    runtime: {
      getManifest: () => ({ version: '0.4.0' }),
      getURL: (path: string) => `chrome-extension://test/${path}`,
      getContexts: () => Promise.resolve([]),
      sendMessage: (message: { type: string }) => {
        sent.push(message);
        return Promise.resolve(undefined);
      },
      reload: () => undefined,
    },
  };
  Object.defineProperty(navigator, 'languages', { configurable: true, value: ['en-US'] });
  Object.defineProperty(navigator, 'permissions', {
    configurable: true,
    value: { query: () => Promise.resolve({ state: 'granted' }) },
  });
  // No API in a unit test: every request fails as unreachable, which each reader
  // already turns into an empty list or a message.
  vi.stubGlobal('fetch', () => Promise.reject(new TypeError('offline')));
}

async function settle() {
  for (let tick = 0; tick < 20; tick += 1) await act(() => Promise.resolve());
}

/** Wait for work that leaves the microtask queue, failing if it never lands. */
async function until(done: () => boolean) {
  for (let attempt = 0; attempt < 50 && !done(); attempt += 1) {
    await act(() => new Promise((resolve) => setTimeout(resolve, 10)));
  }
  expect(done()).toBe(true);
}

async function render(node: () => Promise<React.ReactNode>, hash = '') {
  history.replaceState(null, '', `/page.html${hash}`);
  document.body.innerHTML = '<div id="app"></div>';
  const element = await node();
  act(() => {
    root = createRoot(document.getElementById('app')!);
    root.render(element);
  });
  await settle();
}

/** Filled controls: buttons painted `bg-primary`. A checked switch is a readout, not one. */
const filledControls = () =>
  [...document.querySelectorAll('button')].filter(
    (button) => button.getAttribute('role') !== 'switch' && /\bbg-primary\b/.test(button.className),
  );

beforeEach(() => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  vi.resetModules();
});

afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  vi.unstubAllGlobals();
});

const SIGNED_IN = {
  'chatofy.recordingNoticeSeen': true,
  'chatofy.accessToken': 'a-token',
  'chatofy.settings': { outbound: false, reportMetrics: true },
  'chatofy.sites': { enabled: true, disabledSites: [] },
};

const settingsPage = async () => {
  const { SettingsPane } = await import('./settings-pane');
  return <SettingsPane />;
};

describe('the settings page', () => {
  it.each([
    ['#translation', ['context']],
    [
      '#audio',
      ['outbound', 'mic-echo-cancellation', 'mic-noise-suppression', 'mic-auto-gain-control'],
    ],
    ['#sites', ['run-enabled', 'run-meet.google.com', 'run-zoom.us', 'run-facebook.com']],
    ['#account', ['credits', 'sign-out']],
    ['#about', ['update-how-to', 'update-reload']],
  ])('keeps every control the popup offered under %s', async (hash, ids) => {
    installChrome(SIGNED_IN);
    await render(settingsPage, hash);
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

  it('offers the language pair and the voice', async () => {
    installChrome(SIGNED_IN);
    await render(settingsPage, '#translation');
    expect(document.body.textContent).toContain(t('extension.languagePair.source'));
    await render(settingsPage, '#audio');
    expect(document.body.textContent).toContain(t('extension.settings.voiceFemale'));
  });

  it('sends a mic switch to the worker, keeping what the overlay stored', async () => {
    installChrome(SIGNED_IN);
    await render(settingsPage, '#audio');
    // The overlay switches the outbound leg on from the call tab meanwhile.
    await act(() =>
      chrome.storage.local.set({ 'chatofy.settings': { outbound: true, reportMetrics: true } }),
    );
    await settle();
    act(() => document.getElementById('mic-noise-suppression')!.click());
    const message = sent.find((m) => m.type === 'settings') as
      { outbound: boolean; micProcessing: { noiseSuppression: boolean } } | undefined;
    expect(message?.outbound).toBe(true);
    expect(message?.micProcessing.noiseSuppression).toBe(false);
  });

  it('writes a platform switch to its own store, not to the worker', async () => {
    installChrome(SIGNED_IN);
    await render(settingsPage, '#sites');
    act(() => document.getElementById('run-zoom.us')!.click());
    expect(local['chatofy.sites']).toEqual({ enabled: true, disabledSites: ['zoom.us'] });
    expect(sent.some((m) => m.type === 'settings')).toBe(false);
  });

  it('offers the web sign-in on the account section when signed out', async () => {
    installChrome({ 'chatofy.recordingNoticeSeen': true });
    await render(settingsPage, '#account');
    expect(document.getElementById('sign-in-open-web')).not.toBeNull();
    expect(document.getElementById('sign-out')).toBeNull();
    expect(filledControls()).toHaveLength(1);
  });
});

const welcomePage = async () => {
  const { WelcomePage } = await import('../../entrypoints/welcome/welcome-page');
  return <WelcomePage />;
};

describe('the welcome page', () => {
  it('opens at the notice and records it only when acknowledged', async () => {
    installChrome({});
    await render(welcomePage);
    const acknowledge = document.getElementById('consent-ok');
    expect(acknowledge?.textContent).toBe(t('extension.consent.acknowledge'));
    expect(document.body.textContent).toContain(t('extension.consent.recordsAudio'));
    expect(document.body.textContent).not.toContain(t('extension.welcome.skip'));
    expect(document.body.textContent).not.toContain(t('extension.welcome.back'));
    expect(filledControls()).toHaveLength(1);
    expect(local['chatofy.recordingNoticeSeen']).toBeUndefined();

    act(() => acknowledge!.click());
    await until(() => document.getElementById('sign-in-open-web') !== null);
    expect(local['chatofy.recordingNoticeSeen']).toBe(true);
    expect(location.hash).toBe('#signIn');
  });

  it('sends a hash past a missing account back to the sign-in step', async () => {
    installChrome({ 'chatofy.recordingNoticeSeen': true });
    await render(welcomePage, '#defaults');
    await until(() => document.getElementById('sign-in-open-web') !== null);
    expect(document.getElementById('welcome-finish')).toBeNull();
  });

  it('records a skipped microphone step and moves on to the defaults', async () => {
    installChrome({
      ...SIGNED_IN,
    });
    Object.defineProperty(navigator, 'permissions', {
      configurable: true,
      value: { query: () => Promise.resolve({ state: 'prompt' }) },
    });
    await render(welcomePage);
    expect(document.getElementById('mic-allow')).not.toBeNull();
    act(() => document.getElementById('welcome-skip')!.click());
    await until(() => document.getElementById('welcome-finish') !== null);
    expect(local['chatofy.setupOptionalSteps']).toEqual(['microphone']);
  });
});
