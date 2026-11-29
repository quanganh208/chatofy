import type { ReactNode } from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { expect, vi } from 'vitest';
import {
  defaultUserPreferences,
  mergePreferences,
  type UserPreferences,
  type UserPreferencesPatch,
} from '@chatofy/types';

/**
 * A stubbed `chrome` and API for rendering the extension's tab pages in happy-dom.
 *
 * Shared by the page specs, never imported by a page. The stores are real maps
 * whose writes fire `chrome.storage.onChanged` the way Chrome does, so a page that
 * follows another context's writes can be tested by writing. The API answers the
 * routes the pages read; anything else is a 401 signed out and a 200 signed in.
 * `/auth/me` answers the account's interface language: by default the one seeded
 * under `chatofy.locale`, so a verify on mount confirms what the page loaded
 * rather than switching it.
 */

type Listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => void;

export interface PageStubs {
  languages?: string[];
  /** Seeded into `chrome.storage.local`. */
  local?: Record<string, unknown>;
  /** Seeded into `chrome.storage.session`. */
  session?: Record<string, unknown>;
  permission?: PermissionState;
  contexts?: unknown[];
  /** The `/billing/me` body; absent answers 503. */
  balance?: unknown;
  usage?: unknown[];
  /** Merged over the account document a signed-in page opens with. */
  account?: Partial<UserPreferences>;
  /** `locale` on `/auth/me`; defaults to the seeded `chatofy.locale`, else `en`. */
  accountLocale?: string;
  /** `PATCH /auth/me` answers 500 instead of writing. */
  localeWriteFails?: boolean;
  /** What `chrome.tabs.query` answers: the tab the popup was opened over. */
  tabs?: Array<{ id: number; url: string }>;
}

export const harness = {
  local: {} as Record<string, unknown>,
  session: {} as Record<string, unknown>,
  listeners: new Set<Listener>(),
  sent: [] as Array<Record<string, unknown> & { type: string }>,
  opened: [] as string[],
  patches: [] as Array<{ method: string; patch: UserPreferencesPatch }>,
  /** Every `/auth/me` request, by method, with the PATCH body when there was one. */
  accountRequests: [] as Array<{ method: string; body?: unknown }>,
  /**
   * The microphone grant the pages read. Change it with `grantMicrophone`, which
   * fires its `change` event the way Chrome does once the grant page is answered.
   */
  permission: { state: 'granted' as PermissionState, events: new EventTarget() },
};

/** Answer the microphone prompt elsewhere, as the grant page in another tab does. */
export function grantMicrophone(state: PermissionState, { fireChange = true } = {}) {
  harness.permission.state = state;
  if (fireChange) harness.permission.events.dispatchEvent(new Event('change'));
}

/** A browser past setup: notice read, a session stored, this machine's own settings. */
export const SIGNED_IN = {
  'chatofy.recordingNoticeSeen': true,
  'chatofy.accessToken': 'a-token',
  'chatofy.settings': { outbound: false, reportMetrics: true },
  'chatofy.sites': { enabled: true, disabledSites: [] },
};

let root: Root | undefined;

/** Fires every storage listener with `changes`, as Chrome does after a write elsewhere. */
export function emit(changes: Record<string, chrome.storage.StorageChange>, area: string) {
  for (const listener of harness.listeners) listener(changes, area);
}

function area(store: Record<string, unknown>, name: string) {
  return {
    get: (key: string) => Promise.resolve({ [key]: store[key] }),
    set: (values: Record<string, unknown>) => {
      const changes: Record<string, chrome.storage.StorageChange> = {};
      for (const [key, value] of Object.entries(values)) {
        changes[key] = { oldValue: store[key], newValue: value };
        store[key] = value;
      }
      emit(changes, name);
      return Promise.resolve();
    },
    remove: (keys: string | string[]) => {
      const changes: Record<string, chrome.storage.StorageChange> = {};
      for (const key of Array.isArray(keys) ? keys : [keys]) {
        if (!(key in store)) continue;
        changes[key] = { oldValue: store[key] };
        delete store[key];
      }
      if (Object.keys(changes).length > 0) emit(changes, name);
      return Promise.resolve();
    },
  };
}

export function installChrome(stubs: PageStubs = {}) {
  harness.local = { ...stubs.local };
  harness.session = { ...stubs.session };
  harness.listeners.clear();
  harness.sent.length = 0;
  harness.opened.length = 0;
  harness.patches.length = 0;
  harness.accountRequests.length = 0;
  const seededLocale = harness.local['chatofy.locale'];
  let accountLocale =
    stubs.accountLocale ?? (typeof seededLocale === 'string' ? seededLocale : 'en');
  const signedIn = typeof harness.local['chatofy.accessToken'] === 'string';
  const base = defaultUserPreferences('en');
  const accountDoc: UserPreferences = {
    ...base,
    pairs: { ...base.pairs, extension: { source: 'en', target: 'vi' } },
    ...stubs.account,
  };
  if (signedIn && !('chatofy.preferences' in harness.local)) {
    harness.local['chatofy.preferences'] = accountDoc;
  }

  (globalThis as Record<string, unknown>).chrome = {
    storage: {
      local: area(harness.local, 'local'),
      session: area(harness.session, 'session'),
      onChanged: {
        addListener: (listener: Listener) => harness.listeners.add(listener),
        removeListener: (listener: Listener) => harness.listeners.delete(listener),
      },
    },
    tabs: {
      query: () => Promise.resolve(stubs.tabs ?? []),
      create: ({ url }: { url: string }) => {
        harness.opened.push(url);
        return Promise.resolve({ id: 2, url });
      },
      update: () => Promise.resolve({}),
    },
    windows: { update: () => Promise.resolve({}) },
    runtime: {
      getManifest: () => ({ version: '0.4.0' }),
      getURL: (path: string) => `chrome-extension://test/${path}`,
      getContexts: () => Promise.resolve([]),
      sendMessage: (message: Record<string, unknown> & { type: string }) => {
        harness.sent.push(message);
        return Promise.resolve(undefined);
      },
      reload: () => undefined,
    },
  };

  const languages = stubs.languages ?? ['en-US'];
  Object.defineProperty(navigator, 'languages', { configurable: true, value: languages });
  Object.defineProperty(navigator, 'language', { configurable: true, value: languages[0] });
  harness.permission = { state: stubs.permission ?? 'granted', events: new EventTarget() };
  const status = {
    get state() {
      return harness.permission.state;
    },
    addEventListener: (type: string, listener: EventListener) =>
      harness.permission.events.addEventListener(type, listener),
    removeEventListener: (type: string, listener: EventListener) =>
      harness.permission.events.removeEventListener(type, listener),
  };
  Object.defineProperty(navigator, 'permissions', {
    configurable: true,
    value: { query: () => Promise.resolve(status) },
  });

  const enveloped = (data: unknown) =>
    Promise.resolve({
      status: 200,
      ok: true,
      json: () => Promise.resolve({ success: true, data }),
    } as Response);
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    const path = new URL(url).pathname;
    if (path === '/me/preferences') {
      const patch = init?.body
        ? (JSON.parse(init.body as string) as { preferences: UserPreferencesPatch }).preferences
        : {};
      harness.patches.push({ method: init?.method ?? 'GET', patch });
      return enveloped({ preferences: mergePreferences(accountDoc, patch), updatedAt: null });
    }
    if (path === '/auth/me' && signedIn) {
      const method = init?.method ?? 'GET';
      const body = init?.body ? (JSON.parse(init.body as string) as unknown) : undefined;
      harness.accountRequests.push({ method, body });
      if (method === 'PATCH') {
        if (stubs.localeWriteFails) return Promise.resolve({ status: 500, ok: false } as Response);
        accountLocale = (body as { locale: string }).locale;
      }
      return enveloped({
        id: 'u1',
        email: 'reader@example.com',
        name: null,
        createdAt: '2026-01-01T00:00:00.000Z',
        locale: accountLocale,
      });
    }
    if (path === '/billing/me') {
      return stubs.balance === undefined
        ? Promise.resolve({ status: 503, ok: false } as Response)
        : enveloped(stubs.balance);
    }
    if (path === '/billing/usage')
      return enveloped({ entries: stubs.usage ?? [], nextCursor: null });
    if (path === '/translation-contexts') return enveloped({ contexts: stubs.contexts ?? [] });
    if (path === '/extension/latest.json') {
      return Promise.resolve({ status: 404, ok: false } as Response);
    }
    return Promise.resolve({
      status: signedIn ? 200 : 401,
      ok: signedIn,
      json: () => Promise.resolve({ success: signedIn, data: null }),
    } as Response);
  });
}

/** Drains the microtask queue: the pages' bootstraps are chains of awaited storage reads. */
export async function settle() {
  for (let tick = 0; tick < 20; tick += 1) await act(() => Promise.resolve());
}

/** Wait for work that leaves the microtask queue, failing if it never lands. */
export async function until(done: () => boolean) {
  for (let attempt = 0; attempt < 50 && !done(); attempt += 1) {
    await act(() => new Promise((resolve) => setTimeout(resolve, 10)));
  }
  expect(done()).toBe(true);
}

/**
 * Renders a page at `hash`. `load` imports the page AFTER the stubs exist and the
 * module registry is reset, because `src/i18n.ts` resolves the reader's language
 * once, at module load.
 */
export async function renderPage(load: () => Promise<ReactNode>, hash = '') {
  history.replaceState(null, '', `/page.html${hash}`);
  document.body.innerHTML = '<div id="app"></div>';
  vi.resetModules();
  const element = await load();
  act(() => {
    root = createRoot(document.getElementById('app')!);
    root.render(element);
  });
  await settle();
}

/**
 * Unmounts, then lets the page's own clean-up finish — a preferences store flushes
 * and writes its cache on the way out, and that write must land in THIS test's
 * stubs, not in the next one's.
 */
export async function unmountPage() {
  act(() => root?.unmount());
  root = undefined;
  await settle();
}

/** Filled controls: buttons painted `bg-primary`. A checked switch is a readout, not one. */
export const filledControls = (scope: ParentNode = document) =>
  [...scope.querySelectorAll('button')].filter(
    (button) =>
      button.getAttribute('role') !== 'switch' && /(^|\s)bg-primary(\s|$)/.test(button.className),
  );

/**
 * A mouse pointer event. Radix `Select` defers opening to a trailing click for a
 * touch pointer, so without `pointerType: 'mouse'` the trigger never opens here.
 */
export const mouse = (type: string, target: EventTarget | null | undefined) =>
  target?.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: 'mouse', button: 0 }));
