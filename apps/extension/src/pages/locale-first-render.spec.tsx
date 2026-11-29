// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { en, vi as viMessages, zh as zhMessages, type MessageKey } from '@chatofy/i18n';
import type { OverlayState } from '../messages';
import { SETTINGS_SECTIONS } from './settings-sections';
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
 * The account's language, from the first paint of every surface, and the picker
 * that changes it.
 *
 * Each page is started through its real entry point (`main.tsx`), which is where
 * the language is read before anything renders. A page that painted English and
 * then flipped would still end in English here: nothing re-renders a page when
 * the language changes, it reloads — so the text a page ends with is the text it
 * first painted.
 */

vi.setConfig({ testTimeout: 20_000 });

const ACCOUNT_VI = { ...SIGNED_IN, 'chatofy.locale': 'vi' };

/** English strings a Vietnamese page must not show: those the two dictionaries word differently. */
const ENGLISH_ONLY = new Set<string>(
  (Object.keys(en) as MessageKey[])
    .filter((key) => en[key] !== viMessages[key] && !en[key].includes('{'))
    .map((key) => en[key]),
);
const VIETNAMESE = new Set<string>(Object.values(viMessages));

function shownText(): string[] {
  const texts = [document.title];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent?.trim();
    if (text) texts.push(text);
  }
  return texts;
}

beforeEach(() => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
});

describe('first render in the account language', () => {
  const PAGES = {
    popup: () => import('../../entrypoints/popup/main'),
    options: () => import('../../entrypoints/options/main'),
    welcome: () => import('../../entrypoints/welcome/main'),
    update: () => import('../../entrypoints/update/main'),
    microphone: () => import('../../entrypoints/microphone/main'),
  };

  afterEach(() => {
    document.body.replaceChildren();
  });

  it.each(Object.entries(PAGES))(
    'paints %s in Vietnamese on an English browser',
    async (_name, start) => {
      installChrome({
        local: ACCOUNT_VI,
        languages: ['en-US'],
        tabs: [{ id: 1, url: 'https://meet.google.com/abc-defg-hij' }],
      });
      document.title = '';
      document.body.innerHTML = '<div id="app"></div>';
      vi.resetModules();
      await act(async () => {
        await start();
      });
      await until(() => (document.getElementById('app')?.childElementCount ?? 0) > 0);
      await settle();

      const texts = shownText();
      expect(texts.filter((text) => ENGLISH_ONLY.has(text))).toEqual([]);
      expect(texts.some((text) => VIETNAMESE.has(text))).toBe(true);
      expect(document.documentElement.lang).toBe('vi');
    },
  );
});

/**
 * Every section and the popup off a call, in each non-English locale. A string
 * translated when its module was imported — before the entry point had read the
 * stored language — would stay in the browser's English here.
 */
describe('no string translated before the stored language applied', () => {
  const DICTIONARIES = { vi: viMessages, zh: zhMessages } as const;
  const englishOnly = (words: Record<MessageKey, string>) =>
    new Set<string>(
      (Object.keys(en) as MessageKey[])
        .filter((key) => en[key] !== words[key] && !en[key].includes('{'))
        .map((key) => en[key]),
    );
  const SCREENS = [
    ...SETTINGS_SECTIONS.map((section) => ({
      name: `settings #${section}`,
      hash: `#${section}`,
      start: () => import('../../entrypoints/options/main'),
    })),
    {
      name: 'the popup off a call',
      hash: '',
      start: () => import('../../entrypoints/popup/main'),
    },
  ];

  afterEach(() => {
    document.body.replaceChildren();
  });

  describe.each(Object.entries(DICTIONARIES))('in %s', (locale, words) => {
    const english = englishOnly(words);
    it.each(SCREENS)('$name', async ({ hash, start }) => {
      installChrome({
        local: { ...SIGNED_IN, 'chatofy.locale': locale },
        languages: ['en-US'],
        tabs: [{ id: 1, url: 'https://example.com/' }],
      });
      history.replaceState(null, '', `/page.html${hash}`);
      document.title = '';
      document.body.innerHTML = '<div id="app"></div>';
      vi.resetModules();
      await act(async () => {
        await start();
      });
      await until(() => (document.getElementById('app')?.childElementCount ?? 0) > 0);
      await settle();

      expect(shownText().filter((text) => english.has(text))).toEqual([]);
    });
  });
});

describe('the interface language picker', () => {
  const settingsPage = async () => {
    const { SettingsPane } = await import('./settings-pane');
    return <SettingsPane />;
  };

  afterEach(async () => {
    await unmountPage();
  });

  async function choose(name: string) {
    await until(() => document.getElementById('locale')?.hasAttribute('disabled') === false);
    act(() => {
      mouse('pointerdown', document.getElementById('locale'));
    });
    await settle();
    const option = [...document.querySelectorAll('[role="option"]')].find(
      (el) => el.textContent === name,
    );
    expect(option, name).toBeDefined();
    act(() => {
      mouse('pointermove', option);
      mouse('pointerdown', option);
      mouse('pointerup', option);
    });
  }

  const patches = () => harness.accountRequests.filter((request) => request.method === 'PATCH');

  it('writes the account once, then keeps what the API took', async () => {
    installChrome({ local: { ...SIGNED_IN, 'chatofy.locale': 'en' } });
    await renderPage(settingsPage, '#appearance');

    await choose(en['common.language.chinese']);
    await until(() => harness.local['chatofy.locale'] === 'zh');

    expect(patches()).toEqual([{ method: 'PATCH', body: { locale: 'zh' } }]);
    expect(document.body.textContent).toContain(en['extension.settings.interfaceLanguageAccount']);
  });

  it('leaves the language as it was, and says so, when the write fails', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    installChrome({ local: { ...SIGNED_IN, 'chatofy.locale': 'en' }, localeWriteFails: true });
    await renderPage(settingsPage, '#appearance');

    await choose(en['common.language.vietnamese']);
    await until(() => document.querySelector('[role="alert"]') !== null);

    expect(patches()).toHaveLength(1);
    expect(harness.local['chatofy.locale']).toBe('en');
    expect(document.querySelector('[role="alert"]')?.textContent).toBe(
      en['extension.settings.interfaceLanguageFailed'],
    );
    expect(document.getElementById('locale')?.getAttribute('aria-describedby')).toBe(
      'interface-language-failed',
    );
  });

  it('follows the browser while signed out, with the picker disabled and saying why', async () => {
    installChrome({ local: { 'chatofy.recordingNoticeSeen': true }, languages: ['vi-VN'] });
    await renderPage(async () => {
      const { loadLocale } = await import('../stored-locale');
      await loadLocale();
      return settingsPage();
    }, '#appearance');

    const trigger = document.getElementById('locale');
    expect(trigger?.hasAttribute('disabled')).toBe(true);
    expect(trigger?.textContent).toBe(viMessages['common.language.vietnamese']);
    expect(document.body.textContent).toContain(
      viMessages['extension.settings.interfaceLanguageBrowser'],
    );
    expect(patches()).toEqual([]);
  });
});

describe('the overlay, when the language changes', () => {
  type Listener = (message: unknown) => void;
  let onMessage: Listener | undefined;

  const idle: OverlayState = { capturing: false, lines: [], outbound: 'off', errors: {} };
  const capturing: OverlayState = { ...idle, capturing: true };

  async function startContentScript(state: OverlayState) {
    installChrome({ local: ACCOUNT_VI, languages: ['en-US'] });
    const chromeStub = (globalThis as { chrome: Record<string, Record<string, unknown>> }).chrome;
    chromeStub.runtime = {
      ...chromeStub.runtime,
      sendMessage: (message: { type: string }) =>
        Promise.resolve(message.type === 'query' ? state : undefined),
      onMessage: { addListener: (listener: Listener) => (onMessage = listener) },
    };
    vi.stubGlobal('defineContentScript', (definition: unknown) => definition);
    history.replaceState(null, '', '/abc-defg-hij');
    document.body.replaceChildren();
    vi.resetModules();
    // The overlay's root is closed; the spy's recorded results are the one way in,
    // and one result per mount is what counts the remounts.
    const spy = vi.spyOn(Element.prototype, 'attachShadow');
    const roots = spy.mock.results;
    const { default: script } = (await import('../../entrypoints/content/index')) as {
      default: { main: () => void };
    };
    script.main();
    await settle();
    return {
      get length() {
        return roots.length;
      },
      at: (index: number): ShadowRoot | undefined => {
        const result = roots[index];
        return result?.type === 'return' ? result.value : undefined;
      },
    };
  }

  const hosts = () => document.body.childElementCount;
  const render = (state: OverlayState) =>
    act(() => onMessage?.({ to: 'content', type: 'render', state }));
  /** The overlay's words: its text and its controls' accessible names. */
  const wordsOf = (root: ShadowRoot | undefined): string[] => {
    if (!root) return [];
    const words: string[] = [];
    for (const el of root.querySelectorAll('*')) {
      const label = el.getAttribute('aria-label');
      if (label) words.push(label);
      for (const node of el.childNodes) {
        const text = node.nodeType === Node.TEXT_NODE ? node.textContent?.trim() : '';
        if (text) words.push(text);
      }
    }
    return words;
  };
  const speaksVietnamese = (root: ShadowRoot | undefined) => {
    const words = wordsOf(root);
    return words.some((w) => VIETNAMESE.has(w)) && !words.some((w) => ENGLISH_ONLY.has(w));
  };
  const speaksEnglish = (root: ShadowRoot | undefined) =>
    wordsOf(root).some((w) => ENGLISH_ONLY.has(w));

  afterEach(() => {
    vi.restoreAllMocks();
    document.body.replaceChildren();
    onMessage = undefined;
  });

  it('mounts in the account language before anything else', async () => {
    const roots = await startContentScript(idle);
    expect(roots.length).toBe(1);
    expect(speaksVietnamese(roots.at(0))).toBe(true);
  });

  it('waits for the capture to stop, then remounts in the new language', async () => {
    const roots = await startContentScript(capturing);
    expect(roots.length).toBe(1);

    await act(async () => {
      await chrome.storage.local.set({ 'chatofy.locale': 'en' });
    });
    await settle();
    // Still the one overlay, still recording, still in the language it opened in:
    // the indicator never blinks out, and no half of the panel switches alone.
    expect(roots.length).toBe(1);
    expect(hosts()).toBe(1);
    expect(speaksVietnamese(roots.at(0))).toBe(true);

    render(capturing);
    await settle();
    expect(roots.length).toBe(1);

    render(idle);
    await settle();
    expect(roots.length).toBe(2);
    expect(hosts()).toBe(1);
    expect(speaksEnglish(roots.at(1))).toBe(true);
  });

  it('stays as it is when the language changed and changed back during the capture', async () => {
    const roots = await startContentScript(capturing);

    await act(async () => {
      await chrome.storage.local.set({ 'chatofy.locale': 'en' });
      await chrome.storage.local.set({ 'chatofy.locale': 'vi' });
    });
    render(idle);
    await settle();

    expect(roots.length).toBe(1);
    expect(speaksVietnamese(roots.at(0))).toBe(true);
  });

  it('remounts at once when nothing is being captured', async () => {
    const roots = await startContentScript(idle);

    await act(async () => {
      await chrome.storage.local.set({ 'chatofy.locale': 'zh' });
    });
    await settle();

    expect(roots.length).toBe(2);
    expect(hosts()).toBe(1);
  });
});
