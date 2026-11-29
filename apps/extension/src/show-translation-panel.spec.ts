import { afterEach, describe, expect, it, vi } from 'vitest';
import { showTranslationPanel } from '../entrypoints/popup/show-translation-panel';

/** "Show translation panel" brings the captured call forward, whatever the overlay answers. */
function stubChrome({ expandFails }: { expandFails: boolean }) {
  const tabsUpdate = vi.fn(() => Promise.resolve({ id: 9, windowId: 4 }));
  const windowsUpdate = vi.fn(() => Promise.resolve({}));
  vi.stubGlobal('chrome', {
    storage: { session: { get: () => Promise.resolve({ 'chatofy.activeTabId': 9 }) } },
    runtime: { sendMessage: () => Promise.resolve({ capturing: true }) },
    tabs: {
      sendMessage: () =>
        expandFails
          ? Promise.reject(
              new Error('Could not establish connection. Receiving end does not exist.'),
            )
          : Promise.resolve(),
      update: tabsUpdate,
    },
    windows: { update: windowsUpdate },
  });
  return { tabsUpdate, windowsUpdate };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('showTranslationPanel', () => {
  it('still brings the call forward when its overlay cannot be told to open', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const chrome = stubChrome({ expandFails: true });

    await expect(showTranslationPanel()).resolves.toBe(true);

    expect(chrome.tabsUpdate).toHaveBeenCalledWith(9, { active: true });
    expect(chrome.windowsUpdate).toHaveBeenCalledWith(4, { focused: true });
    warn.mockRestore();
  });

  it('opens the panel and brings the call forward', async () => {
    const chrome = stubChrome({ expandFails: false });

    await expect(showTranslationPanel()).resolves.toBe(true);

    expect(chrome.tabsUpdate).toHaveBeenCalledWith(9, { active: true });
  });
});
