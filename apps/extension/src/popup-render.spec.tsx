// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  defaultUserPreferences,
  mergePreferences,
  type SessionLanguagePair,
  type UserPreferences,
  type UserPreferencesPatch,
} from '@chatofy/types';
import { createTranslator, en, vi as viMessages } from '@chatofy/i18n';
import { rememberRoomPair } from './room-language-memory';

/**
 * Headroom for the first mount's compile of the popup's whole module graph
 * (Radix, React, the entrypoint chain), which measured up to ~5s on CI. Only the
 * first test pays; the rest run in tens of milliseconds. Scoped to this file
 * because the cost is this file's alone.
 */
vi.setConfig({ testTimeout: 20_000 });

/**
 * The popup, rendered: the wiring under the state choice in `popup-view.ts`.
 *
 * No Chrome here, so nothing about layout or MV3 policy — the e2e suite owns
 * those. What this covers is that each state renders its one action and that
 * the action reaches the right place: the worker, the welcome page, Settings.
 *
 * Everything is stubbed before the module is imported, and the module is
 * re-imported per mount, so no test inherits another's storage.
 */

interface Stubs {
  /** `navigator.languages`. Pinned to English unless a case says otherwise. */
  languages?: string[];
  noticeSeen?: boolean;
  /** A stored access token. */
  signedIn?: boolean;
  /** The API refuses the stored token and there is no refresh token. */
  tokenRejected?: boolean;
  /** Storage never answers. */
  storageHangs?: boolean;
  permission?: PermissionState;
  tabUrl?: string;
  overlay?: unknown;
  /** What the worker answers a second `query` with (the Show panel click). */
  laterOverlay?: unknown;
  /** The tab the worker records as captured, in `storage.session`. */
  capturedTabId?: number;
  settings?: Record<string, unknown>;
  sites?: { enabled: boolean; disabledSites: string[] };
  /** What `GET /billing/me` answers with. Unset answers 503. */
  balance?: unknown;
  /** What the web app's `/extension/latest.json` answers. Unset answers 404. */
  latest?: unknown;
  installedVersion?: string;
  /** The room memory, as stored under `chatofy.roomLanguages`. */
  rooms?: unknown;
  /** The room memory's read does not answer until this is resolved. */
  roomsRead?: Promise<void>;
}

const sent: unknown[] = [];
/** Every preferences PATCH the popup sent the account. */
const preferencePatches: UserPreferencesPatch[] = [];
/** Messages sent to a tab: `[tabId, message]`. */
const tabMessages: [number, unknown][] = [];
const tabUpdates: [number, unknown][] = [];
const opened: string[] = [];
let reloads = 0;
const written: Record<string, unknown> = {};
const storageListeners = new Set<
  (changes: Record<string, { oldValue?: unknown; newValue?: unknown }>, area: string) => void
>();
let root: Root | undefined;

const t = createTranslator(en);

function installChrome({
  languages = ['en-US'],
  noticeSeen = true,
  signedIn = true,
  tokenRejected = false,
  storageHangs = false,
  permission = 'granted',
  tabUrl = 'https://meet.google.com/abc-defg-hij',
  overlay = { capturing: false, lines: [], outbound: 'off', errors: {} },
  laterOverlay,
  capturedTabId,
  settings = {},
  sites = { enabled: true, disabledSites: [] },
  balance,
  latest,
  installedVersion = '0.2.0',
  rooms,
  roomsRead,
}: Stubs) {
  storageListeners.clear();
  const store: Record<string, unknown> = {
    'chatofy.settings': { reportMetrics: true, outbound: false, ...settings },
    'chatofy.sites': sites,
  };
  const base = defaultUserPreferences('en');
  const accountDoc = {
    ...base,
    pairs: { ...base.pairs, extension: { source: 'en', target: 'vi' } },
  };
  if (signedIn) store['chatofy.preferences'] = accountDoc;
  if (noticeSeen) store['chatofy.recordingNoticeSeen'] = true;
  if (rooms !== undefined) store['chatofy.roomLanguages'] = rooms;
  if (signedIn) store['chatofy.accessToken'] = 'a-stored-access-token';
  const session: Record<string, unknown> = {};
  if (capturedTabId !== undefined) session['chatofy.activeTabId'] = capturedTabId;

  let queries = 0;
  const get = (bag: Record<string, unknown>) => (key: string) =>
    storageHangs
      ? new Promise(() => undefined)
      : key === 'chatofy.roomLanguages' && roomsRead
        ? roomsRead.then(() => ({ [key]: bag[key] }))
        : Promise.resolve({ [key]: bag[key] });

  (globalThis as Record<string, unknown>).chrome = {
    storage: {
      local: {
        get: get(store),
        set: (values: Record<string, unknown>) => {
          Object.assign(written, values);
          Object.assign(store, values);
          return Promise.resolve();
        },
        remove: () => Promise.resolve(),
      },
      session: {
        get: get(session),
        set: (values: Record<string, unknown>) => {
          Object.assign(session, values);
          return Promise.resolve();
        },
        remove: () => Promise.resolve(),
      },
      onChanged: {
        addListener: (listener: Parameters<(typeof storageListeners)['add']>[0]) =>
          storageListeners.add(listener),
        removeListener: (listener: Parameters<(typeof storageListeners)['add']>[0]) =>
          storageListeners.delete(listener),
      },
    },
    tabs: {
      query: () => Promise.resolve([{ id: 1, url: tabUrl, active: true }]),
      create: ({ url }: { url: string }) => {
        opened.push(url);
        return Promise.resolve({ id: 2, url });
      },
      update: (tabId: number, props: unknown) => {
        tabUpdates.push([tabId, props]);
        return Promise.resolve({ id: tabId, windowId: 7 });
      },
      sendMessage: (tabId: number, message: unknown) => {
        tabMessages.push([tabId, message]);
        return Promise.resolve();
      },
    },
    windows: { update: () => Promise.resolve() },
    runtime: {
      getManifest: () => ({ version: installedVersion }),
      reload: () => {
        reloads += 1;
      },
      // No extension page is open, so every page opens in a new tab.
      getContexts: () => Promise.resolve([]),
      sendMessage: (message: { type: string }) => {
        sent.push(message);
        // The worker's answer to a pick, from the same module it writes with.
        if (message.type === 'roomPair') {
          const { url, languagePair } = message as unknown as {
            url: string;
            languagePair: SessionLanguagePair;
          };
          return rememberRoomPair(url, languagePair).then((remembered) => ({ remembered }));
        }
        if (message.type !== 'query') return Promise.resolve(undefined);
        queries += 1;
        return Promise.resolve(queries > 1 && laterOverlay !== undefined ? laterOverlay : overlay);
      },
      getURL: (path: string) => `chrome-extension://test/${path}`,
    },
  };

  Object.defineProperty(navigator, 'languages', { configurable: true, value: languages });
  Object.defineProperty(navigator, 'language', { configurable: true, value: languages[0] });
  Object.defineProperty(navigator, 'permissions', {
    configurable: true,
    value: { query: () => Promise.resolve({ state: permission }) },
  });

  // Every request the popup makes is answered here: left unstubbed they are REAL
  // requests to localhost:3000, which on a developer's machine is a running API.
  const enveloped = (data: unknown) =>
    Promise.resolve({
      status: 200,
      ok: true,
      json: () => Promise.resolve({ success: true, data }),
    } as Response);
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    if (url.endsWith('/me/preferences')) {
      const patch = init?.body
        ? (JSON.parse(init.body as string) as { preferences: UserPreferencesPatch }).preferences
        : {};
      if (init?.body) preferencePatches.push(patch);
      return enveloped({
        preferences: mergePreferences(accountDoc as UserPreferences, patch),
        updatedAt: null,
      });
    }
    if (url.endsWith('/billing/me')) {
      return balance === undefined
        ? Promise.resolve({ status: 503, ok: false } as Response)
        : enveloped(balance);
    }
    if (url.endsWith('/billing/usage')) return enveloped({ entries: [], nextCursor: null });
    if (url.endsWith('/extension/latest.json')) {
      return Promise.resolve({
        status: latest === undefined ? 404 : 200,
        ok: latest !== undefined,
        json: () => Promise.resolve(latest ?? { version: null }),
      } as Response);
    }
    return Promise.resolve({ status: signedIn && !tokenRejected ? 200 : 401 } as Response);
  });
}

/** Do something, then drain the microtask queue the popup's reads run on. */
async function settle(work: () => void) {
  await act(async () => {
    work();
    for (let tick = 0; tick < 10; tick += 1) await Promise.resolve();
  });
}

/** For work that leaves the microtask queue. */
async function until(done: () => boolean) {
  for (let attempt = 0; attempt < 50 && !done(); attempt += 1) {
    await act(() => new Promise((resolve) => setTimeout(resolve, 10)));
  }
  expect(done()).toBe(true);
}

async function mount(stubs: Stubs = {}) {
  installChrome(stubs);
  document.body.innerHTML = '';
  const app = document.createElement('div');
  app.id = 'app';
  document.body.append(app);
  vi.resetModules();
  const { Popup } = await import('../entrypoints/popup/popup');
  await settle(() => {
    root = createRoot(app);
    root.render(<Popup />);
  });
  return app;
}

function remount() {
  act(() => root?.unmount());
  root = undefined;
}

const byId = (id: string) => document.getElementById(id);
const toggle = () => byId('toggle') as HTMLButtonElement | null;
const state = () => byId('state')?.dataset.state;

/** The accent-budget rule's own count: exact `bg-primary` on a control. */
const accentFilled = () =>
  [...document.querySelectorAll('button, a, [role="button"]')].filter((el) =>
    el.classList.contains('bg-primary'),
  );

beforeEach(() => {
  sent.length = 0;
  preferencePatches.length = 0;
  tabMessages.length = 0;
  tabUpdates.length = 0;
  opened.length = 0;
  reloads = 0;
  for (const key of Object.keys(written)) delete written[key];
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(async () => {
  remount();
  // The account store flushes on unmount; let it reach the stubbed fetch rather
  // than a real one after the stubs are gone.
  await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
  vi.unstubAllGlobals();
});

describe('ready on a meeting tab', () => {
  it('shows the call, the pair and one Start', async () => {
    await mount();
    expect(state()).toBe('ready');
    expect(byId('chrome')?.textContent).toContain(t('extension.popup.chipReady'));
    expect(byId('state')?.textContent).toContain('Google Meet');
    expect(byId('site-url')?.textContent).toBe('meet.google.com/abc-defg-hij');
    expect(toggle()?.textContent).toBe(t('extension.popup.start'));
    expect(toggle()?.disabled).toBe(false);
    expect(accentFilled().map((el) => el.id)).toEqual(['toggle']);
  });

  it('starts on the active tab, leaving a room with no memory to the worker', async () => {
    await mount();
    await settle(() => toggle()?.click());
    // No pair: the account's sent explicitly would read as a pick for the room.
    expect(sent).toContainEqual({ to: 'worker', type: 'start', tabId: 1 });
    expect(state()).toBe('capturing');
  });

  it('keeps a pair change on a room for that call, and leaves the account alone', async () => {
    await mount();
    const swap = byId('swap-speakers') as HTMLButtonElement | null;
    expect(swap).not.toBeNull();
    await settle(() => swap?.click());
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));

    expect(sent.filter((m) => (m as { type: string }).type === 'settings')).toEqual([]);
    expect(preferencePatches).toEqual([]);
    expect(written['chatofy.settings']).toBeUndefined();
    await settle(() => toggle()?.click());
    expect(sent).toContainEqual(
      expect.objectContaining({ type: 'start', languagePair: { source: 'vi', target: 'en' } }),
    );
  });

  it('sends a change on a page that names no room to the account, the only place for it', async () => {
    await mount({ tabUrl: 'https://us02web.zoom.us/wc/join' });
    expect(state()).toBe('ready');
    await settle(() => (byId('swap-speakers') as HTMLButtonElement).click());
    await until(() => sent.some((m) => (m as { type: string }).type === 'settings'));
    expect(sent.find((m) => (m as { type: string }).type === 'settings')).toMatchObject({
      languagePair: { source: 'vi', target: 'en' },
    });
    expect(written['chatofy.roomLanguages']).toBeUndefined();
    // With no room to keep it, the pair shown goes with the Start.
    await settle(() => toggle()?.click());
    expect(sent).toContainEqual(
      expect.objectContaining({ type: 'start', languagePair: { source: 'vi', target: 'en' } }),
    );
  });

  /** `reportMetrics` has no control and must survive a save; `apiBaseUrl` is never written. */
  it('carries the settings it does not show across a save', async () => {
    await mount();
    await settle(() => toggle()?.click());
    expect(written['chatofy.settings']).toMatchObject({ reportMetrics: true });
    expect(written['chatofy.settings']).not.toHaveProperty('apiBaseUrl');
  });

  it('says the microphone is missing when the outbound leg is on', async () => {
    await mount({ settings: { outbound: true }, permission: 'prompt' });
    expect(byId('mic-allow')).not.toBeNull();
    expect(byId('state')?.textContent).toContain(t('extension.popup.microphoneNeeded'));
    remount();

    await mount({ settings: { outbound: false }, permission: 'prompt' });
    expect(byId('mic-allow')).toBeNull();
  });

  it('shows a capture failure beside Start', async () => {
    await mount({
      overlay: { capturing: false, lines: [], outbound: 'off', errors: { capture: 'Tab closed.' } },
    });
    expect(byId('status')?.textContent).toBe('Tab closed.');
    expect(toggle()?.textContent).toBe(t('extension.popup.start'));
  });
});

describe('who speaks what', () => {
  const settingsSent = () => sent.filter((m) => (m as { type: string }).type === 'settings');
  const lines = () => [
    byId('direction-inbound')?.textContent,
    byId('direction-outbound')?.textContent,
  ];
  const MEET_ROOM = 'meet:abc-defg-hij';

  it('asks both rows and says both directions, the user’s leg off', async () => {
    await mount();
    const rows = [...document.querySelectorAll('[role=combobox]')].map((el) =>
      el.getAttribute('aria-label'),
    );
    expect(rows).toEqual([t('extension.languagePair.me'), t('extension.languagePair.other')]);
    expect(lines()).toEqual([
      'They speak English → you read Vietnamese',
      'You speak Vietnamese → not translated (off)',
    ]);
    expect(byId('room-hint')).toBeNull();
    expect(settingsSent()).toEqual([]);
  });

  it('turns the user’s leg on from the popup and says where it goes', async () => {
    await mount({ permission: 'prompt' });
    const outbound = byId('outbound') as HTMLButtonElement;
    expect(outbound.getAttribute('aria-checked')).toBe('false');
    expect(byId('mic-allow')).toBeNull();

    await settle(() => outbound.click());
    expect(settingsSent()).toHaveLength(1);
    expect(settingsSent()[0]).toMatchObject({ outbound: true });
    // This machine's switch, not a pair change: the account's pair is not sent.
    expect(settingsSent()[0]).not.toHaveProperty('languagePair');
    expect(lines()[1]).toBe('You speak Vietnamese → they hear English');
    // Chrome has not granted the microphone: said before Start, with a way to allow it.
    expect(byId('mic-allow')).not.toBeNull();
    // A switch is a readout: Start is still the one filled control.
    expect(accentFilled().map((el) => el.id)).toEqual(['toggle']);
  });

  it('opens a remembered room on its pair for that call only, and Start carries it', async () => {
    await mount({
      rooms: { [MEET_ROOM]: { pair: { source: 'zh', target: 'vi' }, at: Date.now() } },
    });
    await until(() => byId('room-hint') !== null);
    expect(byId('room-hint')?.textContent).toBe(t('extension.popup.roomPairRestored'));
    expect(lines()[0]).toBe('They speak Chinese → you read Vietnamese');
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    // The account's pair stays the default for rooms with no memory.
    expect(settingsSent()).toEqual([]);
    expect(preferencePatches).toEqual([]);

    await settle(() => toggle()?.click());
    expect(sent).toContainEqual(
      expect.objectContaining({ type: 'start', languagePair: { source: 'zh', target: 'vi' } }),
    );
  });

  it('says so without a write when the account already holds the room’s pair', async () => {
    await mount({
      rooms: { [MEET_ROOM]: { pair: { source: 'en', target: 'vi' }, at: Date.now() } },
    });
    await until(() => byId('room-hint') !== null);
    expect(settingsSent()).toEqual([]);
  });

  it('ignores a room memory older than 90 days', async () => {
    const old = Date.now() - 91 * 24 * 60 * 60 * 1000;
    await mount({ rooms: { [MEET_ROOM]: { pair: { source: 'zh', target: 'vi' }, at: old } } });
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(byId('room-hint')).toBeNull();
    expect(lines()[0]).toBe('They speak English → you read Vietnamese');
  });

  it('does not reopen a running capture on a remembered pair', async () => {
    await mount({
      overlay: { capturing: true, lines: [], outbound: 'off', errors: {} },
      rooms: { [MEET_ROOM]: { pair: { source: 'zh', target: 'vi' }, at: Date.now() } },
    });
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(settingsSent()).toEqual([]);
  });

  it('remembers a change made on a room, for that room', async () => {
    await mount();
    await settle(() => (byId('swap-speakers') as HTMLButtonElement).click());
    await until(() => byId('room-hint') !== null);
    expect(byId('room-hint')?.textContent).toBe(t('extension.popup.roomPairRemembered'));
    expect(written['chatofy.roomLanguages']).toMatchObject({
      [MEET_ROOM]: { pair: { source: 'vi', target: 'en' } },
    });
  });

  it('remembers a pick through the worker, never by writing the memory itself', async () => {
    await mount();
    await settle(() => (byId('swap-speakers') as HTMLButtonElement).click());
    expect(sent).toContainEqual({
      to: 'worker',
      type: 'roomPair',
      url: 'https://meet.google.com/abc-defg-hij',
      languagePair: { source: 'vi', target: 'en' },
    });
  });

  it('remembers nothing for a plain Start', async () => {
    await mount();
    await settle(() => toggle()?.click());
    expect(written['chatofy.roomLanguages']).toBeUndefined();
    expect(sent.some((m) => (m as { type: string }).type === 'roomPair')).toBe(false);
  });

  it('does not run a Start clicked before the room’s memory arrives on the account’s pair', async () => {
    let answer: () => void = () => undefined;
    const roomsRead = new Promise<void>((resolve) => (answer = resolve));
    await mount({
      rooms: { [MEET_ROOM]: { pair: { source: 'zh', target: 'vi' }, at: Date.now() } },
      roomsRead,
    });
    expect(state()).toBe('ready');
    await settle(() => toggle()?.click());
    // The account's pair is on screen, but it is not sent: the worker reads the
    // room's memory itself and starts on it.
    const start = sent.find((m) => (m as { type: string }).type === 'start');
    expect(start).toEqual({ to: 'worker', type: 'start', tabId: 1 });
    answer();
  });
});

describe('capturing', () => {
  const running = { capturing: true, lines: [], outbound: 'sending', errors: {} };

  it('says what is translated and offers Stop in live red, no accent', async () => {
    await mount({ overlay: running });
    expect(state()).toBe('capturing');
    expect(byId('chrome')?.textContent).toContain(t('extension.popup.chipTranslating'));
    expect(byId('state')?.textContent).toContain(t('extension.status.capturingIntoMeeting'));
    expect(toggle()?.textContent).toBe(t('extension.popup.stop'));
    expect(toggle()?.dataset.variant).toBe('live');
    expect(accentFilled()).toEqual([]);
  });

  it('shows how long the capture has run when the worker knows its start', async () => {
    await mount({ overlay: { ...running, capturingSince: Date.now() - 65_000 } });
    expect(byId('chrome')?.textContent).toContain(
      `${t('extension.popup.chipTranslating')} · 01:05`,
    );
  });

  it('shows no time for a capture whose start is unknown', async () => {
    await mount({ overlay: running });
    expect(byId('chrome')?.textContent).not.toMatch(/\d\d:\d\d/);
  });

  it('keeps a running capture stoppable from the wrong tab', async () => {
    await mount({ tabUrl: 'https://example.com/', overlay: running });
    expect(toggle()?.textContent).toBe(t('extension.popup.stop'));
    await settle(() => toggle()?.click());
    expect(sent).toContainEqual({ to: 'worker', type: 'stop' });
  });

  it('does not call another tab’s capture "this call", and offers to go there', async () => {
    await mount({ tabUrl: 'https://example.com/', overlay: running, capturedTabId: 42 });
    expect(byId('capture-detail')?.textContent).toBe(t('extension.status.capturingElsewhere'));
    expect(byId('site-url')).toBeNull();
    expect(byId('show-panel')?.textContent).toBe(t('extension.popup.goToCall'));
  });

  it('says the reader’s own speech stays theirs when the call is elsewhere', async () => {
    await mount({ overlay: { ...running, outbound: 'monitor' }, capturedTabId: 42 });
    expect(byId('capture-detail')?.textContent).toBe(
      t('extension.status.capturingElsewhereForYou'),
    );
  });

  it('names the call over the captured tab, with no line the chip already says', async () => {
    await mount({ overlay: { ...running, outbound: 'off' }, capturedTabId: 1 });
    expect(byId('state')?.textContent).toContain('Google Meet');
    expect(byId('capture-detail')).toBeNull();
    expect(byId('show-panel')?.textContent).toBe(t('extension.popup.showPanel'));
  });

  it('keeps it stoppable while signed out', async () => {
    await mount({ signedIn: false, overlay: running });
    expect(toggle()?.textContent).toBe(t('extension.popup.stop'));
  });

  it('opens the panel on the captured tab without sending it any state', async () => {
    await mount({ overlay: running, laterOverlay: running, capturedTabId: 42 });
    await settle(() => byId('show-panel')?.click());
    await until(() => tabUpdates.length > 0);
    expect(tabMessages).toEqual([[42, { to: 'content', type: 'expand' }]]);
    expect(tabUpdates).toEqual([[42, { active: true }]]);
  });

  it('sends nothing when the capture ended meanwhile', async () => {
    await mount({
      overlay: running,
      laterOverlay: { capturing: false, lines: [], outbound: 'off', errors: {} },
      capturedTabId: 42,
    });
    await settle(() => byId('show-panel')?.click());
    expect(tabMessages).toEqual([]);
    expect(tabUpdates).toEqual([]);
  });
});

describe('not on a call', () => {
  it('lists the platforms with a way to open each, and no Start', async () => {
    await mount({ tabUrl: 'https://example.com/' });
    expect(state()).toBe('unavailable');
    expect(toggle()).toBeNull();
    expect(byId('state')?.textContent).toContain(t('extension.popup.openCallTitle'));
    const rows = document.querySelectorAll('#platforms li');
    expect(rows).toHaveLength(3);
    await settle(() => rows[0]?.querySelector('button')?.click());
    expect(opened).toEqual(['https://meet.google.com/']);
    expect(accentFilled()).toEqual([]);
  });

  it('names the fix on a Zoom page outside the web client', async () => {
    await mount({ tabUrl: 'https://us02web.zoom.us/j/123' });
    expect(byId('state')?.textContent).toContain(t('extension.popup.zoomDesktop'));
    expect(toggle()).toBeNull();
  });

  it('sends a switched-off platform to the Sites settings', async () => {
    await mount({ sites: { enabled: true, disabledSites: ['meet.google.com'] } });
    expect(byId('chrome')?.textContent).toContain(t('extension.popup.chipOff'));
    expect(byId('state')?.textContent).toContain(
      t('extension.status.offOn', { site: 'Google Meet' }),
    );
    expect(toggle()).toBeNull();
    await settle(() => byId('open-site-settings')?.click());
    await until(() => opened.length > 0);
    expect(opened).toEqual(['chrome-extension://test/options.html#sites']);
    expect(accentFilled()).toHaveLength(1);
  });
});

describe('setup incomplete', () => {
  it('names the notice first and offers no way to start', async () => {
    await mount({ noticeSeen: false, signedIn: false });
    expect(state()).toBe('setup');
    expect(toggle()).toBeNull();
    expect(byId('setup-remaining')?.textContent).toBe(
      t('extension.popup.setupRemaining', { step: t('extension.popup.setupStepNotice') }),
    );
    expect(accentFilled().map((el) => el.id)).toEqual(['continue-setup']);
    await settle(() => byId('continue-setup')?.click());
    await until(() => opened.length > 0);
    expect(opened).toEqual(['chrome-extension://test/welcome.html#notice']);
  });

  it('names the sign-in once the notice is read', async () => {
    await mount({ signedIn: false });
    expect(byId('setup-remaining')?.textContent).toContain(t('extension.popup.setupStepSignIn'));
    expect(toggle()).toBeNull();
  });

  it('goes back to setup when the API refuses the stored token', async () => {
    await mount({ tokenRejected: true });
    await until(() => state() === 'setup');
    expect(toggle()).toBeNull();
  });

  it('moves to ready by itself when the sign-in finishes', async () => {
    await mount({ signedIn: false });
    expect(state()).toBe('setup');
    await settle(() => {
      (
        globalThis as { chrome: { storage: { local: { set: (v: unknown) => void } } } }
      ).chrome.storage.local.set({ 'chatofy.accessToken': 'a.fresh.token' });
      for (const listener of storageListeners) {
        listener({ 'chatofy.accessToken': { newValue: 'a.fresh.token' } }, 'local');
      }
    });
    expect(state()).toBe('ready');
  });

  it('shows nothing while storage has not answered', async () => {
    await mount({ storageHangs: true });
    expect(state()).toBe('pending');
    expect(toggle()).toBeNull();
    expect(byId('continue-setup')).toBeNull();
  });
});

describe('the footer', () => {
  const balance = {
    totalCredits: 84,
    planCredits: 84,
    topupCredits: 0,
    planResetsAt: null,
    plan: 'free',
    proSource: null,
    checkoutAllowed: false,
    rails: { polar: 'unavailable', sepay: 'unavailable' },
  };

  it('shows what is left and opens Settings', async () => {
    await mount({ balance });
    await until(() => (byId('credits')?.textContent ?? '') !== '');
    expect(byId('credits')?.textContent).toBe(
      t('extension.popup.creditsLeft', {
        credits: t('common.billing.creditAmount', { credits: '84' }),
      }),
    );
    await settle(() => byId('open-settings')?.click());
    await until(() => opened.length > 0);
    expect(opened).toEqual(['chrome-extension://test/options.html']);
  });

  it('says the balance did not load in a line short enough to fit, and the popup still works', async () => {
    await mount();
    await until(() => (byId('credits')?.textContent ?? '') !== '');
    expect(byId('credits')?.textContent).toBe(t('extension.popup.creditsUnavailable'));
    // The full sentence, with its next step, stays reachable on hover.
    expect(byId('credits')?.title).toBe(t('extension.credits.loadFailed'));
    expect(byId('credits')?.title).not.toMatch(/HTTP|503/);
    expect(toggle()?.disabled).toBe(false);
  });

  it('is not part of the setup state', async () => {
    await mount({ signedIn: false });
    expect(byId('footer')).toBeNull();
  });
});

describe('the update notice', () => {
  const release = {
    version: '0.3.0',
    publishedAt: '2026-11-27T00:00:00.000Z',
    downloadUrl:
      'https://github.com/o/r/releases/download/extension-v0.3.0/chatofy-extension-0.3.0.zip',
    releaseUrl: 'https://github.com/o/r/releases/tag/extension-v0.3.0',
    size: 123456,
  };
  const notice = () => byId('update');

  it('says a newer version is out, and offers to install it or explain, not to restart', async () => {
    await mount({ latest: release });
    expect(notice()?.textContent).toContain(t('extension.update.available', { version: '0.3.0' }));
    await settle(() => byId('update-install')?.click());
    await settle(() => byId('update-how-to')?.click());
    await until(() => opened.length === 2);
    expect(opened).toEqual([
      'chrome-extension://test/update.html#start',
      'http://localhost:3001/extension#update',
    ]);
    // Restarting after a by-hand update is offered in Settings › About only.
    expect(byId('update-reload')).toBeNull();
    expect(reloads).toBe(0);
  });

  it('spends no accent: Start stays the only filled control', async () => {
    await mount({ latest: release });
    const actions = [...(notice()?.querySelectorAll('button') ?? [])];
    expect(actions).toHaveLength(2);
    expect(accentFilled().map((el) => el.id)).toEqual(['toggle']);
  });

  it('shows during setup too: an outdated build is worth knowing either way', async () => {
    await mount({ latest: release, signedIn: false });
    expect(notice()).not.toBeNull();
  });

  it('stays away when the installed version is current', async () => {
    await mount({ latest: release, installedVersion: '0.3.0' });
    expect(notice()).toBeNull();
  });
});

describe('in Vietnamese', () => {
  const tvi = createTranslator(viMessages);

  it('renders every state in the browser language', async () => {
    await mount({ languages: ['vi-VN', 'en-US'] });
    expect(toggle()?.textContent).toBe(tvi('extension.popup.start'));
    expect(byId('chrome')?.textContent).toContain(tvi('extension.popup.chipReady'));
    expect(byId('open-settings')?.textContent).toBe(tvi('extension.popup.settings'));
    // The document's `lang` is set by the entry point once the stored language
    // is read; `locale-first-render.spec.tsx` starts the popup through it.
    remount();

    await mount({ languages: ['vi'], tabUrl: 'https://example.com/' });
    expect(byId('state')?.textContent).toContain(tvi('extension.popup.openCallTitle'));
    expect(byId('state')?.textContent).not.toContain(en['extension.popup.openCallTitle']);
    remount();

    await mount({ languages: ['vi'], signedIn: false });
    expect(byId('setup-remaining')?.textContent).toBe(
      tvi('extension.popup.setupRemaining', { step: tvi('extension.popup.setupStepSignIn') }),
    );
  });

  /** Language names are lower case inside a sentence, so the swap button's name is too. */
  it('writes language names in lower case inside the swap button name', async () => {
    await mount({ languages: ['vi'] });
    const swap = byId('swap-speakers');
    const name = swap?.getAttribute('aria-label') ?? '';
    expect(name).toMatch(/tiếng (Việt|Anh|Trung)/);
    expect(name).not.toMatch(/Tiếng/);
  });
});
