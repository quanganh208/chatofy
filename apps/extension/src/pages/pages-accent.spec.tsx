// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTranslator, en } from '@chatofy/i18n';
import {
  filledControls,
  installChrome,
  renderPage,
  SIGNED_IN,
  unmountPage,
  until,
} from './page-test-harness';

/**
 * The accent budget on the extension pages the other page specs do not reach:
 * the welcome page once setup is finished, the microphone page in each answer,
 * and the update page at rest. At most one filled control per screen state, the
 * rule `.claude/rules/development-rules.md` states for every app screen.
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

const stubMicrophone = (answer: 'granted' | 'denied') =>
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: {
      getUserMedia: () =>
        answer === 'granted'
          ? Promise.resolve({ getTracks: () => [] } as unknown as MediaStream)
          : Promise.reject(new DOMException('Permission denied', 'NotAllowedError')),
    },
  });

describe('accent budget on the extension pages', () => {
  it('spends none on the welcome page once setup is finished', async () => {
    installChrome({
      local: { ...SIGNED_IN, 'chatofy.setupOptionalSteps': ['microphone', 'defaults'] },
    });
    await renderPage(async () => {
      const { WelcomePage } = await import('../../entrypoints/welcome/welcome-page');
      return <WelcomePage />;
    });
    await until(() => document.getElementById('done-title') !== null);
    expect(filledControls()).toHaveLength(0);
  });

  it.each(['granted', 'denied'] as const)(
    'spends at most one on the microphone page when Chrome answers %s',
    async (answer) => {
      installChrome({ permission: answer === 'granted' ? 'granted' : 'denied' });
      stubMicrophone(answer);
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      await renderPage(async () => {
        const { MicrophonePage } = await import('../../entrypoints/microphone/microphone-page');
        return <MicrophonePage />;
      });
      await until(() => document.querySelector('#outcome[data-outcome]') !== null);
      expect(document.querySelector('#outcome')?.getAttribute('data-outcome')).toBe(
        answer === 'granted' ? 'ok' : 'bad',
      );
      expect(filledControls().length).toBeLessThanOrEqual(1);
    },
  );

  it('spends one on the update page at rest', async () => {
    installChrome({ local: SIGNED_IN });
    // happy-dom has no IndexedDB, so the page finds no saved folder: the first-run state.
    vi.stubGlobal('indexedDB', undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await renderPage(async () => {
      const { UpdatePage } = await import('../../entrypoints/update/update-page');
      return <UpdatePage />;
    });
    await until(() => document.getElementById('primary') !== null);
    expect(filledControls()).toHaveLength(1);
  });

  it('moves the accent to Continue when Chrome holds a standing block on the welcome page', async () => {
    installChrome({ local: SIGNED_IN, permission: 'denied' });
    stubMicrophone('denied');
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await renderPage(async () => {
      const { WelcomePage } = await import('../../entrypoints/welcome/welcome-page');
      return <WelcomePage />;
    }, '#microphone');
    await until(() => document.getElementById('mic-allow') !== null);
    act(() => document.getElementById('mic-allow')!.click());
    await until(() => document.getElementById('recover') !== null);
    // Allow could only fail again, and Skip would be a second name for Continue.
    expect(document.getElementById('mic-allow')).toBeNull();
    expect(document.getElementById('welcome-skip')).toBeNull();
    expect(filledControls().map((el) => el.id)).toEqual(['welcome-continue']);
  });

  it('offers to check again, not to allow, on the microphone page under a standing block', async () => {
    installChrome({ permission: 'denied' });
    stubMicrophone('denied');
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await renderPage(async () => {
      const { MicrophonePage } = await import('../../entrypoints/microphone/microphone-page');
      return <MicrophonePage />;
    });
    await until(() => document.getElementById('recover') !== null);
    expect(document.getElementById('ask')?.textContent).toBe(t('extension.page.tryAgain'));
  });

  it('keeps one way out while the web sign-in tab is open', async () => {
    installChrome({
      local: { 'chatofy.recordingNoticeSeen': true },
      session: { pendingWebSignIn: { verifier: 'a-pending-verifier', createdAt: Date.now() } },
    });
    await renderPage(async () => {
      const { WelcomePage } = await import('../../entrypoints/welcome/welcome-page');
      return <WelcomePage />;
    }, '#signIn');
    await until(() => document.getElementById('sign-in-waiting') !== null);
    expect(document.getElementById('sign-in-cancel')).not.toBeNull();
    expect(document.getElementById('sign-in-reopen')).not.toBeNull();
    expect(document.getElementById('welcome-back')).toBeNull();
    // Both in the step's footer row, where every other step puts its actions.
    const footer = document.getElementById('step-footer');
    expect(footer?.contains(document.getElementById('sign-in-reopen'))).toBe(true);
  });

  it('points a blocked microphone at the recovery steps, not at Settings', async () => {
    installChrome({ local: SIGNED_IN, permission: 'denied' });
    stubMicrophone('denied');
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await renderPage(async () => {
      const { WelcomePage } = await import('../../entrypoints/welcome/welcome-page');
      return <WelcomePage />;
    }, '#microphone');
    await until(() => document.getElementById('mic-allow') !== null);
    act(() => document.getElementById('mic-allow')!.click());
    await until(() => document.querySelector('[role=alert]') !== null);
    expect(document.body.textContent).not.toContain(t('extension.welcome.microphoneLater'));
    expect(document.getElementById('recover')).not.toBeNull();
    expect(filledControls().length).toBeLessThanOrEqual(1);
  });
});
