// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
});
