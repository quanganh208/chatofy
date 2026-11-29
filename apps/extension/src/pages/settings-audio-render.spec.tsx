// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTranslator, en } from '@chatofy/i18n';
import {
  filledControls,
  harness,
  installChrome,
  mouse,
  renderPage,
  settle,
  SIGNED_IN,
  unmountPage,
  until,
  type PageStubs,
} from './page-test-harness';

/**
 * Settings › Audio: the voice the meeting is read in, the voice the other
 * people hear, and the sample button beside each — every picker state the
 * voice catalog can be in, and every way a sample can end.
 */

vi.setConfig({ testTimeout: 20_000 });

const t = createTranslator(en);

const VOICES = [
  { token: 'vi-1', label: 'Lan', gender: 'female' },
  { token: 'vi-2', label: 'Minh', gender: 'male' },
];

/** What the stubbed API answers on the two voice routes. */
const api = {
  voices: (_language: string): Promise<Response> | null => enveloped({ voices: VOICES }),
  preview: (): Promise<Response> =>
    enveloped({ audioBase64: 'UklGRg==', audioMimeType: 'audio/wav' }),
  previewBodies: [] as unknown[],
  voiceAsks: [] as string[],
};

const ERROR_CODE: Record<number, string> = {
  429: 'RATE_LIMITED',
  500: 'INTERNAL_ERROR',
  503: 'SERVICE_UNAVAILABLE',
};

function enveloped(data: unknown, status = 200) {
  return Promise.resolve({
    status,
    ok: status < 300,
    json: () =>
      Promise.resolve(
        status < 300
          ? { success: true, data, meta: { requestId: 'r', timestamp: 't' } }
          : {
              success: false,
              error: { code: ERROR_CODE[status] ?? 'INTERNAL_ERROR', message: 'refused' },
              meta: { requestId: 'r', timestamp: 't' },
            },
      ),
  } as Response);
}

/** Every sample the page plays, standing in for `HTMLAudioElement`. */
class FakeAudio {
  static made: FakeAudio[] = [];
  static refusePlay = false;
  volume = 1;
  paused = true;
  onended: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(readonly src: string) {
    FakeAudio.made.push(this);
  }
  play() {
    if (FakeAudio.refusePlay) return Promise.reject(new Error('NotAllowedError'));
    this.paused = false;
    return Promise.resolve();
  }
  pause() {
    this.paused = true;
  }
  finish() {
    this.paused = true;
    this.onended?.();
  }
}

function install(stubs: PageStubs = {}) {
  installChrome({ local: SIGNED_IN, ...stubs });
  const base = globalThis.fetch;
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    const { pathname, searchParams } = new URL(url);
    if (pathname === '/translate/voices') {
      const language = searchParams.get('language') ?? '';
      api.voiceAsks.push(language);
      return api.voices(language) ?? new Promise(() => {});
    }
    if (pathname === '/translate/voices/preview') {
      api.previewBodies.push(JSON.parse(init?.body as string));
      return api.preview();
    }
    return base(url, init);
  });
  vi.stubGlobal('Audio', FakeAudio);
}

const settingsPage = async () => {
  const { SettingsPane } = await import('./settings-pane');
  return <SettingsPane />;
};

const byId = (id: string) => document.getElementById(id);
const voiceMessages = () => harness.sent.filter((message) => message.type === 'voice');
const patches = () => harness.patches.filter((entry) => entry.method === 'PATCH');

async function choose(triggerId: string, name: string) {
  act(() => {
    mouse('pointerdown', byId(triggerId));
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
  await settle();
}

beforeEach(() => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  api.voices = () => enveloped({ voices: VOICES });
  api.preview = () => enveloped({ audioBase64: 'UklGRg==', audioMimeType: 'audio/wav' });
  api.previewBodies.length = 0;
  api.voiceAsks.length = 0;
  FakeAudio.made.length = 0;
  FakeAudio.refusePlay = false;
});

afterEach(async () => {
  await unmountPage();
  vi.unstubAllGlobals();
});

describe('the voice picker', () => {
  it('lists both genders, each led by its default, and shows the default with no token', async () => {
    install();
    await renderPage(settingsPage, '#audio');
    await until(() => byId('meeting-voice')?.tagName === 'BUTTON');
    expect(byId('meeting-voice')?.textContent).toBe('Default · Female');
    // The meeting is read in Vietnamese, so that is the catalog asked for.
    expect(api.voiceAsks).toEqual(['vi']);

    act(() => {
      mouse('pointerdown', byId('meeting-voice'));
    });
    await settle();
    const options = [...document.querySelectorAll('[role="option"]')].map((el) => el.textContent);
    // Inside the list the gender is the group heading's to say.
    expect(options).toEqual(['Default', 'Lan', 'Default', 'Minh']);
  });

  it('shows the saved voice by its name', async () => {
    install({ account: { voices: { vi: { voice: 'vi-2', gender: 'male' } } } });
    await renderPage(settingsPage, '#audio');
    await until(() => byId('meeting-voice')?.textContent === 'Minh');
  });

  it("shows a token the catalog no longer lists as its gender's default", async () => {
    install({ account: { voices: { vi: { voice: 'gone', gender: 'male' } } } });
    await renderPage(settingsPage, '#audio');
    await until(() => byId('meeting-voice')?.textContent === 'Default · Male');
  });

  it('holds its height while loading, and lists nothing yet', async () => {
    install();
    api.voices = () => null;
    await renderPage(settingsPage, '#audio');
    expect(document.querySelector('[data-slot="skeleton"]')).not.toBeNull();
    expect(byId('meeting-voice')).toBeNull();
    expect(document.body.textContent).not.toContain(t('extension.settings.voiceListFailed'));
  });

  it('says the list failed rather than showing nothing', async () => {
    install();
    api.voices = () => enveloped(null, 500);
    await renderPage(settingsPage, '#audio');
    await until(() =>
      (document.body.textContent ?? '').includes(t('extension.settings.voiceListFailed')),
    );
  });

  it('renders no picker for a backend with no voices, and keeps the sample', async () => {
    install();
    api.voices = () => enveloped({ voices: [] });
    await renderPage(settingsPage, '#audio');
    await settle();
    expect(byId('meeting-voice')).toBeNull();
    expect(document.querySelector('[data-slot="skeleton"]')).toBeNull();
    expect(byId('meeting-sample')).not.toBeNull();
  });

  it('hides the speed only when the backend says it has none', async () => {
    install();
    api.voices = () => enveloped({ voices: VOICES, speedAdjustable: false });
    await renderPage(settingsPage, '#audio');
    await until(() => byId('meeting-voice')?.tagName === 'BUTTON');
    expect(document.body.textContent).not.toContain(t('extension.settings.speed'));
  });

  it('writes a chosen voice to that language only, and hands it to the worker', async () => {
    install();
    await renderPage(settingsPage, '#audio');
    await until(() => byId('meeting-voice')?.tagName === 'BUTTON');
    await choose('meeting-voice', 'Minh');

    await until(() => patches().length === 1);
    expect(patches()[0]!.patch).toEqual({ voices: { vi: { voice: 'vi-2', gender: 'male' } } });
    expect(voiceMessages()).toEqual([
      {
        to: 'worker',
        type: 'voice',
        patch: { voice: 'vi-2', gender: 'male' },
        persist: true,
        language: 'vi',
      },
    ]);
  });
});

describe('speak, speed and volume', () => {
  it('hides the voice controls while the translation is not read aloud', async () => {
    install();
    await renderPage(settingsPage, '#audio');
    act(() => byId('meeting-speak')!.click());
    await settle();
    expect(byId('meeting-sample')).toBeNull();
    expect(byId('meeting-volume')).toBeNull();
    expect(voiceMessages().at(-1)).toMatchObject({ patch: { speak: false }, persist: true });
  });

  it('sends a dragged volume live and writes it once let go', async () => {
    install();
    await renderPage(settingsPage, '#audio');
    const thumb = byId('meeting-volume')!.querySelector<HTMLElement>('[role=slider]')!;
    act(() => {
      thumb.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    });
    await settle();
    // One live, one kept, both the same value (Radix may report either first).
    expect(
      voiceMessages()
        .map((message) => message.persist)
        .sort(),
    ).toEqual([false, true]);
    for (const message of voiceMessages()) {
      expect(message).toMatchObject({ patch: { volume: 0.99 }, language: 'vi' });
    }
    await until(() => patches().length === 1);
    expect(patches()[0]!.patch).toEqual({ voices: { vi: { volume: 0.99 } } });
    expect(byId('meeting-volume')!.closest('div')?.parentElement?.textContent).toContain('99%');
  });

  it('chooses one of the six speeds', async () => {
    install();
    await renderPage(settingsPage, '#audio');
    const fast = [...document.querySelectorAll<HTMLElement>('[role=radio]')].find(
      (el) => el.textContent === '1.5×',
    );
    act(() => fast!.click());
    await until(() => patches().length === 1);
    expect(patches()[0]!.patch).toEqual({ voices: { vi: { speed: 1.5 } } });
  });

  it('is disabled signed out, and says why', async () => {
    install({ local: { 'chatofy.recordingNoticeSeen': true } });
    await renderPage(settingsPage, '#audio');
    expect(document.body.textContent).toContain(t('extension.settings.voiceSignIn'));
    expect(byId('meeting-speak')?.hasAttribute('disabled')).toBe(true);
    expect(byId('meeting-sample')?.hasAttribute('disabled')).toBe(true);
    expect(api.voiceAsks).toEqual([]);
  });
});

describe('the voice the other people hear', () => {
  const outboundOn = { ...SIGNED_IN, 'chatofy.settings': { outbound: true, reportMetrics: true } };

  it('appears only while the user is translated too', async () => {
    install();
    await renderPage(settingsPage, '#audio');
    expect(byId('outbound-sample')).toBeNull();
    await unmountPage();

    install({ local: outboundOn });
    await renderPage(settingsPage, '#audio');
    await until(() => byId('outbound-voice')?.tagName === 'BUTTON');
    expect(document.body.textContent).toContain(t('extension.settings.outboundVoice'));
    // Always read aloud: no switch of its own. No volume: the stored one is how
    // loud the reader listens to English, and the meeting sets its own level.
    expect(byId('outbound-speak')).toBeNull();
    expect(byId('outbound-volume')).toBeNull();
    // They hear English: the user speaks the meeting's target, Vietnamese.
    expect(api.voiceAsks).toContain('en');
  });

  it("writes only that language's voice, through the worker with the language named", async () => {
    install({ local: outboundOn });
    await renderPage(settingsPage, '#audio');
    const slow = [
      ...byId('outbound-voice')!.closest('section')!.querySelectorAll<HTMLElement>('[role=radio]'),
    ].find((el) => el.textContent === '0.75×');
    act(() => slow!.click());
    await until(() => patches().length === 1);
    expect(patches()[0]!.patch).toEqual({ voices: { en: { speed: 0.75 } } });
    expect(voiceMessages().at(-1)).toEqual({
      to: 'worker',
      type: 'voice',
      patch: { speed: 0.75 },
      persist: true,
      language: 'en',
    });
  });
});

describe('the voice sample', () => {
  it('plays the current voice at the chosen volume, and stops', async () => {
    install({
      account: { voices: { vi: { voice: 'vi-2', gender: 'male', speed: 1.25, volume: 0.5 } } },
    });
    await renderPage(settingsPage, '#audio');
    await until(() => byId('meeting-voice')?.textContent === 'Minh');
    expect(byId('meeting-sample')?.getAttribute('aria-label')).toBe('Play a sample of Minh');

    act(() => byId('meeting-sample')!.click());
    await until(() => FakeAudio.made.length === 1);
    expect(api.previewBodies).toEqual([
      { language: 'vi', gender: 'male', speed: 1.25, voice: 'vi-2' },
    ]);
    const sample = FakeAudio.made[0]!;
    expect(sample.src).toBe('data:audio/wav;base64,UklGRg==');
    expect(sample.volume).toBe(0.5);
    await until(
      () => byId('meeting-sample')?.textContent === t('extension.settings.voicePreviewStop'),
    );
    expect(document.body.textContent).toContain(t('extension.settings.voicePreviewPlaying'));

    act(() => byId('meeting-sample')!.click());
    await settle();
    expect(sample.paused).toBe(true);
    expect(byId('meeting-sample')?.textContent).toBe(t('extension.settings.voicePreview'));
  });

  it('plays the unsaved choice, not the saved one', async () => {
    install();
    await renderPage(settingsPage, '#audio');
    await until(() => byId('meeting-voice')?.tagName === 'BUTTON');
    await choose('meeting-voice', 'Minh');
    act(() => byId('meeting-sample')!.click());
    await until(() => api.previewBodies.length === 1);
    expect(api.previewBodies[0]).toMatchObject({ voice: 'vi-2', gender: 'male' });
  });

  it('plays one sample at a time', async () => {
    install({
      local: { ...SIGNED_IN, 'chatofy.settings': { outbound: true, reportMetrics: true } },
    });
    await renderPage(settingsPage, '#audio');
    await until(() => byId('outbound-sample') !== null);
    act(() => byId('meeting-sample')!.click());
    await until(() => FakeAudio.made.length === 1);
    act(() => byId('outbound-sample')!.click());
    await until(() => FakeAudio.made.length === 2);

    expect(FakeAudio.made[0]!.paused).toBe(true);
    expect(FakeAudio.made[1]!.paused).toBe(false);
    expect(byId('meeting-sample')?.textContent).toBe(t('extension.settings.voicePreview'));
    expect(byId('outbound-sample')?.textContent).toBe(t('extension.settings.voicePreviewStop'));
  });

  it('goes back to Play when the sample ends', async () => {
    install();
    await renderPage(settingsPage, '#audio');
    act(() => byId('meeting-sample')!.click());
    await until(() => FakeAudio.made.length === 1);
    act(() => FakeAudio.made[0]!.finish());
    await settle();
    expect(byId('meeting-sample')?.textContent).toBe(t('extension.settings.voicePreview'));
  });

  it.each([
    [503, 'common.realtime.languageUnavailable'],
    [429, 'extension.settings.voicePreviewWait'],
    [500, 'extension.settings.voicePreviewFailed'],
  ] as const)('words a %s for the reader, beside the voice', async (status, key) => {
    install();
    api.preview = () => enveloped(null, status);
    await renderPage(settingsPage, '#audio');
    act(() => byId('meeting-sample')!.click());
    await until(() => byId('meeting-sample-failed') !== null);
    expect(byId('meeting-sample-failed')?.textContent).toBe(t(key));
    expect(byId('meeting-sample-failed')?.getAttribute('role')).toBe('alert');
    expect(FakeAudio.made).toHaveLength(0);
    expect(byId('meeting-sample')?.textContent).toBe(t('extension.settings.voicePreview'));
  });

  it('says so when the browser refuses to play it', async () => {
    install();
    FakeAudio.refusePlay = true;
    await renderPage(settingsPage, '#audio');
    act(() => byId('meeting-sample')!.click());
    await until(() => byId('meeting-sample-failed') !== null);
    expect(byId('meeting-sample-failed')?.textContent).toBe(
      t('extension.settings.voicePreviewFailed'),
    );
  });
});

describe('accent budget on Settings › Audio', () => {
  it.each([
    ['at rest', false],
    ['with the outbound voice and a sample playing', true],
  ])('spends none %s', async (_name, outbound) => {
    install({
      local: { ...SIGNED_IN, 'chatofy.settings': { outbound, reportMetrics: true } },
    });
    await renderPage(settingsPage, '#audio');
    await until(() => byId('meeting-voice')?.tagName === 'BUTTON');
    if (outbound) {
      act(() => byId('outbound-sample')!.click());
      await until(() => FakeAudio.made.length === 1);
    }
    expect(filledControls()).toHaveLength(0);
  });
});
