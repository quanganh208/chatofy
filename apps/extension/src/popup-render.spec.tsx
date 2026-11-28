// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  defaultUserPreferences,
  mergePreferences,
  type UserPreferences,
  type UserPreferencesPatch,
} from '@chatofy/types';
import { createTranslator, en, vi as viMessages } from '@chatofy/i18n';

/**
 * Scoped to this file, because the cost it covers is this file's alone.
 *
 * The first `mount()` compiles the popup's whole module graph — Radix, React,
 * the entrypoint chain — and that compile lands inside the first test. On CI it
 * measured 3300ms, 3489ms, 4565ms and 4958ms across four passing runs, so the 5s
 * default was spent down to its last one percent and an ordinary slow draw
 * failed it at 5048ms. Only the first test pays: the transform cache is warm
 * after that and the other ten run in 40-200ms.
 *
 * So this budget is headroom for a compile, not slack for the assertions. That
 * is why it is set here rather than in `vitest.config.ts` — the other twenty
 * spec files in this package are cheap, and a package-wide bump would loosen
 * their budgets for no reason.
 *
 * Priming the import in `beforeAll` would move the cost, but not somewhere
 * safe. The module may only be imported once its stubs exist — `consent-gate`
 * reads storage and attaches a listener at load — so a priming import would
 * evaluate it against a DOM that no test asserts on.
 */
vi.setConfig({ testTimeout: 20_000 });

/**
 * The popup, rendered.
 *
 * A fast loop under the e2e suite, not a replacement for it: this has no Chrome,
 * so it cannot say whether a real popup lays out inside 320px, whether the
 * settings pane scrolls sideways, or whether MV3's policy allows what the bundle
 * does. What it does cover is the wiring — that the tree mounts at all, that the
 * notice gates the primary action, and that changing a setting reaches the worker
 * rather than storage — none of which needs a browser and all of which used to
 * cost a full extension build to check.
 *
 * Everything is stubbed before the module is imported. `consent-gate` reads
 * storage and attaches a listener at module load, deliberately, so a static import
 * would run it against a bare happy-dom and leave the notice in whatever state
 * the first test produced.
 */

interface Stubs {
  /** `navigator.languages`. Pinned to English unless a case says otherwise. */
  languages?: string[];
  consentSeen?: boolean;
  /** A stored access token. Defaulted on, so the capture UI is what renders. */
  signedIn?: boolean;
  permission?: PermissionState;
  tabUrl?: string;
  overlay?: unknown;
  /** What `GET /translation-contexts` answers with. Empty hides the picker. */
  contexts?: unknown[];
  /** Merged over the stored settings, for cases that turn on one of them. */
  settings?: Record<string, unknown>;
  /** Merged over the cached account preferences the popup opens from. */
  account?: Record<string, unknown>;
  /** What `GET /billing/me` answers with. Unset answers 503, which the pane reports. */
  balance?: unknown;
  /** The entries `GET /billing/usage` answers with. */
  usage?: unknown[];
  /** What the web app's `/extension/latest.json` answers. Unset answers 404, no release. */
  latest?: unknown;
  /** `chrome.runtime.getManifest().version`. */
  installedVersion?: string;
  /** A web sign-in started this long ago (ms) is waiting in `storage.session`. */
  pendingSignInAge?: number;
}

const sent: unknown[] = [];
/** Tabs the popup opened, and how many times it asked Chrome to reload the extension. */
const opened: string[] = [];
let reloads = 0;
/** Every request the popup made to `/me/preferences`. */
const patches: { method: string; patch: unknown }[] = [];
const written: Record<string, unknown> = {};
/** `chrome.storage.session`, which holds a web sign-in in progress. */
const sessionStore: Record<string, unknown> = {};
/** Every `chrome.storage.onChanged` listener the popup attached. */
const storageListeners = new Set<
  (changes: Record<string, { oldValue?: unknown; newValue?: unknown }>, area: string) => void
>();
let root: Root | undefined;

/**
 * The words the English popup says, read from the dictionary rather than pinned
 * here, so a copy edit changes the dictionary and not this file. The browser
 * language is pinned per mount because happy-dom's default is not a promise.
 */
const t = createTranslator(en);

function installChrome({
  languages = ['en-US'],
  consentSeen = true,
  signedIn = true,
  permission = 'granted',
  tabUrl = 'https://meet.google.com/abc-defg-hij',
  overlay = { capturing: false, lines: [], outbound: 'off', errors: {} },
  contexts = [],
  settings = {},
  account = {},
  balance,
  usage = [],
  latest,
  installedVersion = '0.2.0',
  pendingSignInAge,
}: Stubs) {
  for (const key of Object.keys(sessionStore)) delete sessionStore[key];
  if (pendingSignInAge !== undefined) {
    sessionStore.pendingWebSignIn = {
      verifier: 'a-pending-verifier',
      createdAt: Date.now() - pendingSignInAge,
    };
  }
  storageListeners.clear();
  const store: Record<string, unknown> = {
    'chatofy.settings': {
      reportMetrics: true,
      outbound: false,
      ...settings,
    },
    'chatofy.sites': { enabled: true, disabledSites: [] },
  };
  // The pair, voice and context are the account's, read from its cached document.
  const base = defaultUserPreferences('en');
  const accountDoc = {
    ...base,
    pairs: { ...base.pairs, extension: { source: 'en', target: 'vi' } },
    ...account,
  };
  if (signedIn) store['chatofy.preferences'] = accountDoc;
  if (consentSeen) store['chatofy.recordingNoticeSeen'] = true;
  if (signedIn) store['chatofy.accessToken'] = 'a-stored-access-token';

  (globalThis as Record<string, unknown>).chrome = {
    storage: {
      local: {
        get: (key: string) => Promise.resolve({ [key]: store[key] }),
        set: (values: Record<string, unknown>) => {
          Object.assign(written, values);
          return Promise.resolve();
        },
        remove: () => Promise.resolve(),
      },
      session: {
        get: (key: string) => Promise.resolve({ [key]: sessionStore[key] }),
        set: (values: Record<string, unknown>) => {
          Object.assign(sessionStore, values);
          return Promise.resolve();
        },
        remove: (key: string) => {
          delete sessionStore[key];
          return Promise.resolve();
        },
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
    },
    runtime: {
      getManifest: () => ({ version: installedVersion }),
      reload: () => {
        reloads += 1;
      },
      sendMessage: (message: { type: string }) => {
        sent.push(message);
        return Promise.resolve(message.type === 'query' ? overlay : undefined);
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

  // The popup revalidates its stored token against GET /auth/me on mount, and
  // now also fetches GET /translation-contexts. Left unstubbed, both are REAL
  // requests to whatever `apiBaseUrl` resolves to — localhost:3000 by default,
  // which on a developer's machine is the api they have running. The auth check
  // would answer 401 to this fake token, the popup signs itself out, and every
  // assertion about the capture UI fails. CI has nothing on that port, so the
  // suite passes there and fails on the machines that matter.
  //
  // Routed by path: `/auth/me` answers per `signedIn`, so the stub says the
  // same thing storage does; `/translation-contexts` answers with `contexts`.
  // `/billing/*` answer for the credits block the same way.
  const enveloped = (data: unknown) =>
    Promise.resolve({
      status: 200,
      ok: true,
      json: () => Promise.resolve({ success: true, data }),
    } as Response);
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    if (typeof url === 'string' && url.endsWith('/me/preferences')) {
      const patch = init?.body
        ? (JSON.parse(init.body as string) as { preferences: UserPreferencesPatch }).preferences
        : {};
      patches.push({ method: init?.method ?? 'GET', patch });
      return enveloped({
        preferences: mergePreferences(accountDoc as UserPreferences, patch),
        updatedAt: null,
      });
    }
    if (typeof url === 'string' && url.endsWith('/billing/me')) {
      return balance === undefined
        ? Promise.resolve({ status: 503, ok: false } as Response)
        : enveloped(balance);
    }
    if (typeof url === 'string' && url.endsWith('/billing/usage')) {
      return enveloped({ entries: usage, nextCursor: null });
    }
    if (typeof url === 'string' && url.endsWith('/extension/latest.json')) {
      return Promise.resolve({
        status: latest === undefined ? 404 : 200,
        ok: latest !== undefined,
        json: () => Promise.resolve(latest ?? { version: null }),
      } as Response);
    }
    if (typeof url === 'string' && url.endsWith('/translation-contexts')) {
      return Promise.resolve({
        status: 200,
        ok: true,
        json: () => Promise.resolve({ success: true, data: { contexts } }),
      } as Response);
    }
    return Promise.resolve({ status: signedIn ? 200 : 401 } as Response);
  });
}

/** The static half of the page, which `index.html` owns in the real build. */
function markup() {
  document.body.innerHTML = '';
  const consent = document.createElement('div');
  consent.id = 'consent';
  consent.hidden = true;
  consent.textContent = en['extension.consent.recordsAudio'];
  const ok = document.createElement('button');
  ok.id = 'consent-ok';
  consent.append(ok);
  const app = document.createElement('div');
  app.id = 'app';
  document.body.append(consent, app);
  return app;
}

/**
 * Do something, then let the tree finish reacting to it.
 *
 * The popup's bootstrap is a chain of awaited storage and tab reads, and the
 * consent gate resolves on its own promise. Each `await` yields, so a single tick
 * leaves the tree half-assembled and assertions read whichever state they caught.
 * Draining the microtask queue is the honest way to wait for work that never
 * touches a timer.
 */
async function settle(work: () => void) {
  await act(async () => {
    work();
    for (let tick = 0; tick < 10; tick += 1) await Promise.resolve();
  });
}

/**
 * Wait for work that leaves the microtask queue. WebCrypto's digest resolves on
 * a real task, so `settle` alone reads the page before the handshake has opened.
 */
async function until(done: () => boolean) {
  for (let attempt = 0; attempt < 50 && !done(); attempt += 1) {
    await act(() => new Promise((resolve) => setTimeout(resolve, 10)));
  }
  expect(done()).toBe(true);
}

async function mount(stubs: Stubs = {}) {
  installChrome(stubs);
  const app = markup();
  vi.resetModules();
  const { Popup } = await import('../entrypoints/popup/popup');
  await settle(() => {
    root = createRoot(app);
    root.render(<Popup />);
  });
  return app;
}

const toggle = () => document.getElementById('toggle') as HTMLButtonElement | null;

beforeEach(() => {
  sent.length = 0;
  opened.length = 0;
  reloads = 0;
  patches.length = 0;
  for (const key of Object.keys(written)) delete written[key];
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  vi.unstubAllGlobals();
});

describe('the popup', () => {
  it('renders its primary action', async () => {
    await mount();
    expect(toggle()?.textContent).toBe(t('extension.capture.start'));
    expect(toggle()?.disabled).toBe(false);
    expect(document.getElementById('status')?.textContent).toBe(t('extension.status.ready'));
  });

  /**
   * The notice gates the button, as state rather than as visibility. A hidden but
   * enabled control is one CSS change away from being live in front of someone who
   * has not been told what it does.
   */
  it('will not start before the recording notice has been acknowledged', async () => {
    await mount({ consentSeen: false });
    expect(document.getElementById('consent')?.hidden).toBe(false);
    expect(toggle()?.disabled).toBe(true);

    await settle(() => document.getElementById('consent-ok')?.click());
    expect(document.getElementById('consent')?.hidden).toBe(true);
    expect(toggle()?.disabled).toBe(false);
  });

  /**
   * Without a token the extension cannot open `/ws/translate` at all — the API
   * refuses the upgrade — so Start is not merely disabled, it is not the thing
   * on screen. Offering it would produce a failure nobody can act on from here.
   */
  it('asks for a sign-in before offering to capture', async () => {
    await mount({ signedIn: false });
    expect(document.getElementById('sign-in')?.hidden).toBe(false);
    expect(document.getElementById('settings')?.hidden).toBe(true);
    // Disabled as well as hidden: a hidden but enabled control is one CSS
    // change away from being live.
    expect(toggle()?.disabled).toBe(true);
  });

  /**
   * Sign-in happens on the web app. The pane holds one way there and no form:
   * a password typed into the popup is exactly what this flow replaced.
   */
  it('signs in through the web, starting a handshake and opening its page', async () => {
    await mount({ signedIn: false });
    const pane = document.getElementById('sign-in')!;
    expect(pane.querySelector('input')).toBeNull();
    expect(pane.querySelectorAll('button')).toHaveLength(1);

    await settle(() => document.getElementById('sign-in-open-web')?.click());
    await until(() => opened.length > 0);

    const pending = sessionStore.pendingWebSignIn as { verifier: string; createdAt: number };
    expect(pending.verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(opened).toHaveLength(1);
    const url = new URL(opened[0]!);
    expect(url.pathname).toBe('/extension/connect');
    expect(url.searchParams.get('challenge')).toMatch(/^[A-Za-z0-9_-]{43}$/);
    // A popup that survives the tab opening says what is left to do.
    expect(document.getElementById('sign-in-waiting')?.textContent).toBe(
      t('extension.signIn.waiting'),
    );
  });

  it('waits on a sign-in started earlier, and can reopen or cancel it', async () => {
    await mount({ signedIn: false, pendingSignInAge: 30_000 });
    expect(document.getElementById('sign-in-waiting')?.textContent).toBe(
      t('extension.signIn.waiting'),
    );
    expect(document.getElementById('sign-in-open-web')).toBeNull();

    await settle(() => document.getElementById('sign-in-reopen')?.click());
    await until(() => opened.length > 0);
    // The same handshake: the verifier is untouched, so the tab already open
    // and the one opened now can both finish it.
    expect((sessionStore.pendingWebSignIn as { verifier: string }).verifier).toBe(
      'a-pending-verifier',
    );
    expect(new URL(opened[0]!).pathname).toBe('/extension/connect');

    await settle(() => document.getElementById('sign-in-cancel')?.click());
    expect(sessionStore.pendingWebSignIn).toBeUndefined();
    expect(document.getElementById('sign-in-open-web')).not.toBeNull();
  });

  it('offers a fresh start when the earlier sign-in is too old to finish', async () => {
    await mount({ signedIn: false, pendingSignInAge: 11 * 60 * 1000 });
    expect(document.getElementById('sign-in-waiting')).toBeNull();
    expect(document.getElementById('sign-in-open-web')).not.toBeNull();
  });

  /** One filled control on the pane in each of its states, and none while waiting. */
  it('spends at most one accent on the sign-in pane', async () => {
    const filled = () =>
      [...document.querySelectorAll('#sign-in button')].filter((button) =>
        /(^|\s)bg-primary(\s|$)/.test(button.className),
      ).length;

    await mount({ signedIn: false });
    expect(filled()).toBe(1);
    act(() => root?.unmount());
    root = undefined;

    await mount({ signedIn: false, pendingSignInAge: 0 });
    expect(filled()).toBe(0);
  });

  it('drops back to the single button when the worker ends the handshake', async () => {
    await mount({ signedIn: false, pendingSignInAge: 0 });
    expect(document.getElementById('sign-in-waiting')).not.toBeNull();

    // What the worker writes after a 401: the code was spent, nothing to wait on.
    await settle(() => {
      for (const listener of storageListeners) {
        listener({ pendingWebSignIn: { oldValue: {}, newValue: undefined } }, 'session');
      }
    });

    expect(document.getElementById('sign-in-waiting')).toBeNull();
    expect(document.getElementById('sign-in-open-web')).not.toBeNull();
  });

  it('stays signed out when a refresh replaces a token that was already stored', async () => {
    await mount({ signedIn: false });
    await settle(() => {
      for (const listener of storageListeners) {
        listener(
          { 'chatofy.accessToken': { oldValue: 'an.old.token', newValue: 'a.renewed.token' } },
          'local',
        );
      }
    });
    expect(document.getElementById('sign-in')?.hidden).toBe(false);
    expect(document.getElementById('settings')?.hidden).toBe(true);
  });

  it('switches to the signed-in view when the worker stores a token', async () => {
    await mount({ signedIn: false, pendingSignInAge: 0 });
    expect(document.getElementById('sign-in')?.hidden).toBe(false);

    await settle(() => {
      for (const listener of storageListeners) {
        listener({ 'chatofy.accessToken': { newValue: 'a.fresh.token' } }, 'local');
      }
    });

    expect(document.getElementById('sign-in')?.hidden).toBe(true);
    expect(document.getElementById('settings')?.hidden).toBe(false);
  });

  /**
   * Consent outranks the token. The notice is about recording at all, which is a
   * larger question than whose account does the translating.
   */
  it('shows the recording notice before the sign-in form, not beside it', async () => {
    await mount({ consentSeen: false, signedIn: false });
    expect(document.getElementById('consent')?.hidden).toBe(false);
    expect(document.getElementById('sign-in')?.hidden).toBe(true);
  });

  /** A tab Chrome cannot capture: Start is refused, and the reason is next to it. */
  it('refuses a tab that is not a meeting, and says why', async () => {
    await mount({ tabUrl: 'https://example.com/' });
    expect(toggle()?.disabled).toBe(true);
    expect(document.getElementById('status')?.textContent).toBe(t('extension.status.unavailable'));
  });

  /** Stop stays available on a tab Start would be refused on. */
  it('keeps a running capture stoppable from the wrong tab', async () => {
    await mount({
      tabUrl: 'https://example.com/',
      overlay: { capturing: true, lines: [], outbound: 'off', errors: {} },
    });
    expect(toggle()?.textContent).toBe(t('extension.capture.stop'));
    expect(toggle()?.disabled).toBe(false);
  });

  /**
   * The language pair, voice and outbound go to the worker, not to storage: a running
   * capture has to be reopened for a change to take effect, and only the worker can
   * do that.
   */
  it('sends a language pair change to the worker rather than writing it', async () => {
    await mount();
    // The swap button's name starts with the dictionary's words for it.
    const swapPrefix = t('extension.languagePair.swap').split('{')[0]!;
    const swap = [...document.querySelectorAll<HTMLButtonElement>('button[aria-label]')].find(
      (button) => button.getAttribute('aria-label')!.startsWith(swapPrefix),
    );
    expect(swap).toBeDefined();
    await settle(() => swap?.click());

    const settings = sent.filter((m) => (m as { type: string }).type === 'settings');
    expect(settings).toHaveLength(1);
    expect(settings[0]).toMatchObject({
      languagePair: { source: 'vi', target: 'en' },
      voiceGender: 'female',
    });
    expect(written['chatofy.settings']).toBeUndefined();
  });

  /**
   * The mic processing switches travel with the other worker-owned settings, so a
   * running capture reopens with them.
   */
  it('sends a mic processing change to the worker rather than writing it', async () => {
    await mount();
    const echo = document.getElementById('mic-echo-cancellation');
    expect(echo).not.toBeNull();
    await settle(() => echo?.click());

    const settings = sent.filter((m) => (m as { type: string }).type === 'settings');
    expect(settings).toHaveLength(1);
    expect(settings[0]).toMatchObject({
      to: 'worker',
      type: 'settings',
      micProcessing: { echoCancellation: false, noiseSuppression: true, autoGainControl: true },
    });
    expect(written['chatofy.settings']).toBeUndefined();
  });

  /**
   * `reportMetrics` has no control any more and must survive a save anyway — the
   * worker and the realtime client still read it. `apiBaseUrl` must not be written
   * back at all: the compile decides it.
   */
  it('carries the settings it does not show across a save', async () => {
    await mount();
    await settle(() => toggle()?.click());
    expect(written['chatofy.settings']).toMatchObject({ reportMetrics: true });
    expect(written['chatofy.settings']).not.toHaveProperty('apiBaseUrl');
  });

  /**
   * Every event below carries `pointerType: 'mouse'`. Radix `Select` branches on
   * it: a touch pointer defers opening to a trailing `click` the way a native
   * `<select>` does, and without the tag here the trigger's `pointerdown` is
   * read as that touch case and never opens the list.
   */
  const mouse = (type: string, target: EventTarget | null | undefined) =>
    target?.dispatchEvent(
      new PointerEvent(type, { bubbles: true, pointerType: 'mouse', button: 0 }),
    );

  describe('the AI Context picker', () => {
    // No control to hide it, and no editor either — the picker only ever
    // selects. Empty is also what a signed-out popup fetches
    // (`use-popup.ts`), so this is the one assertion for both cases.
    it('is hidden with no contexts', async () => {
      await mount({ contexts: [] });
      expect(document.getElementById('context')).toBeNull();
    });

    it('choosing one writes settings', async () => {
      await mount({
        contexts: [
          {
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
          },
        ],
      });

      const trigger = document.getElementById('context');
      expect(trigger).not.toBeNull();
      await settle(() => mouse('pointerdown', trigger));

      const option = [...document.querySelectorAll('[role="option"]')].find(
        (el) => el.textContent === 'Sprint planning',
      );
      expect(option).toBeDefined();

      // A native select fires its choice on mouseUP over the option, after the
      // pointer has moved onto it; Radix mirrors that rather than reacting to
      // pointerDown alone, so all three land here.
      await settle(() => {
        mouse('pointermove', option);
        mouse('pointerdown', option);
        mouse('pointerup', option);
      });

      // The context is the account's: written to its cached document and sent
      // to the API, and never into this machine's settings.
      expect(written['chatofy.preferences']).toMatchObject({
        contextId: 'a5f3e2b1-1234-4a5b-8c9d-000000000001',
      });
      expect(patches).toContainEqual({
        method: 'PATCH',
        patch: { contextId: 'a5f3e2b1-1234-4a5b-8c9d-000000000001' },
      });
      expect(written['chatofy.settings']).toBeUndefined();
    });

    it('reads as no context when the stored id is not in the library', async () => {
      // A context deleted on web leaves its id in extension storage. Handed to
      // the picker unreconciled, the trigger shows neither a name nor the empty
      // label — it renders blank, and the meeting runs unhinted while the popup
      // looks like it has a selection.
      await mount({
        account: { contextId: 'a5f3e2b1-1234-4a5b-8c9d-00000000dead' },
        contexts: [
          {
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
          },
        ],
      });

      const trigger = document.getElementById('context');
      expect(trigger).not.toBeNull();
      expect(trigger?.textContent).toBe(t('extension.settings.noContext'));
    });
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
  const notice = () => document.getElementById('update');

  it('says a newer version is out, and offers to install it, explain, and reload', async () => {
    await mount({ latest: release });
    expect(notice()?.hidden).toBe(false);
    expect(notice()?.textContent).toContain(t('extension.update.available', { version: '0.3.0' }));

    // Update opens the extension's own update page; the by-hand path stays one click away.
    await settle(() => document.getElementById('update-install')?.click());
    await settle(() => document.getElementById('update-how-to')?.click());
    expect(opened).toEqual([
      'chrome-extension://test/update.html',
      'http://localhost:3001/extension#update',
    ]);

    await settle(() => document.getElementById('update-reload')?.click());
    expect(reloads).toBe(1);
  });

  it('spends no accent: Start stays the only filled control', async () => {
    await mount({ latest: release });
    const actions = [...(notice()?.querySelectorAll('button') ?? [])];
    expect(actions).toHaveLength(3);
    for (const action of actions) expect(action.className, action.id).not.toMatch(/\bbg-primary\b/);
  });

  it('shows signed out too, but not over the recording notice', async () => {
    await mount({ latest: release, signedIn: false });
    expect(notice()?.hidden).toBe(false);
    act(() => root?.unmount());
    root = undefined;

    await mount({ latest: release, consentSeen: false });
    expect(notice()?.hidden).toBe(true);
  });

  it('stays away when the installed version is current', async () => {
    await mount({ latest: release, installedVersion: '0.3.0' });
    expect(notice()).toBeNull();
  });

  it('stays away when there is no release yet', async () => {
    await mount();
    expect(notice()).toBeNull();
    expect(toggle()?.textContent).toBe(t('extension.capture.start'));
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

  it('shows the balance split, the plan and the newest rows, and sends buying to the web', async () => {
    await mount({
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
    const credits = document.getElementById('credits');
    const amount = (credits: string) => t('common.billing.creditAmount', { credits });
    expect(credits?.textContent).toContain(t('common.billing.totalCredits'));
    expect(credits?.textContent).toContain(amount('2.5'));
    expect(credits?.textContent).toContain(
      t('extension.credits.plan', { plan: t('common.billing.planPro') }),
    );
    expect(credits?.textContent).toContain(t('extension.credits.buyOnWeb'));
    const rows = document.querySelectorAll('#credit-usage li');
    expect(rows.length).toBe(5);
    expect(rows[0]?.textContent).toContain(`+${amount('250')}`);
    expect(rows[1]?.textContent).toContain(`\u2212${t('common.billing.creditAmountOne')}`);
    // A readout: nothing in it is a control to press.
    expect(credits?.querySelector('button, a, input')).toBeNull();
  });

  it('says why buying is closed for an account not let in to checkout', async () => {
    await mount({ balance: { ...balance, checkoutAllowed: false } });
    expect(document.getElementById('credits')?.textContent).toContain(
      t('common.billing.checkoutClosed'),
    );
  });

  it('reports a balance that failed to load and still renders the popup', async () => {
    await mount();
    expect(document.getElementById('credits')?.textContent).toContain(
      t('extension.credits.loadFailed', { status: 503 }),
    );
    expect(toggle()?.textContent).toBe(t('extension.capture.start'));
  });
});

/**
 * The popup in the reader's language. Vietnamese is the case worth proving: it is
 * the product's first audience, and every string here used to be English
 * whatever the browser said.
 */
describe('in Vietnamese', () => {
  const tvi = createTranslator(viMessages);

  it('renders the popup in the browser language', async () => {
    await mount({ languages: ['vi-VN', 'en-US'] });

    expect(toggle()?.textContent).toBe(tvi('extension.capture.start'));
    expect(document.getElementById('status')?.textContent).toBe(tvi('extension.status.ready'));
    const settings = document.getElementById('settings')?.textContent ?? '';
    expect(settings).toContain(tvi('common.audio.echoCancellation'));
    expect(settings).toContain(tvi('extension.settings.outbound'));
    expect(settings).toContain(tvi('extension.settings.runsOn'));
    expect(settings).toContain(tvi('common.auth.signOut'));
    // Nothing English left where Vietnamese was asked for.
    expect(settings).not.toContain(en['common.audio.echoCancellation']);
    expect(settings).not.toContain(en['extension.settings.outbound']);
    expect(document.documentElement.lang).toBe('vi');
  });

  /**
   * A language name is a capitalised label on its own ("Tiếng Việt") and lower case
   * inside a sentence, so the swap button's name must carry the lower-case form.
   */
  it('writes language names in lower case inside the swap button name', async () => {
    await mount({ languages: ['vi'] });
    const swapPrefix = tvi('extension.languagePair.swap').split('{')[0]!;
    const swap = [...document.querySelectorAll<HTMLButtonElement>('button[aria-label]')].find(
      (button) => button.getAttribute('aria-label')!.startsWith(swapPrefix),
    );
    const name = swap?.getAttribute('aria-label') ?? '';
    expect(name).toMatch(/tiếng (Việt|Anh|Trung)/);
    expect(name).not.toMatch(/Tiếng/);
  });

  it('renders the sign-in pane in the browser language', async () => {
    await mount({ languages: ['vi'], signedIn: false });

    const signIn = document.getElementById('sign-in')?.textContent ?? '';
    expect(signIn).toContain(tvi('extension.signIn.intro'));
    expect(signIn).toContain(tvi('extension.signIn.openWeb'));
  });
});
