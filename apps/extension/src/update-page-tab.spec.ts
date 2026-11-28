import { describe, expect, it, vi } from 'vitest';
import { openUpdatePage, type UpdateTabApi } from './update-page-tab';

const URL = 'chrome-extension://enpjmmejnkgfekgcbohgjcbbhckngham/update.html';

function fakeChrome(open: Array<{ tabId: number; windowId: number }>) {
  const api = {
    runtime: {
      getURL: vi.fn(
        (path: string) => `chrome-extension://enpjmmejnkgfekgcbohgjcbbhckngham/${path}`,
      ),
      getContexts: vi.fn(() => Promise.resolve(open)),
    },
    tabs: { create: vi.fn(() => Promise.resolve({})), update: vi.fn(() => Promise.resolve({})) },
    windows: { update: vi.fn(() => Promise.resolve({})) },
  };
  return api;
}

// The fakes implement only the calls `openUpdatePage` makes, not Chrome's full overloads.
const asApi = (fake: ReturnType<typeof fakeChrome>) => fake as unknown as UpdateTabApi;

describe('openUpdatePage', () => {
  it('opens the page in a new tab when none is open', async () => {
    const fake = fakeChrome([]);
    await openUpdatePage(asApi(fake));
    expect(fake.runtime.getContexts).toHaveBeenCalledWith({
      contextTypes: ['TAB'],
      documentUrls: [URL],
    });
    expect(fake.tabs.create).toHaveBeenCalledWith({ url: URL, active: true });
  });

  it('focuses the update page already open instead of opening a second', async () => {
    const fake = fakeChrome([{ tabId: 7, windowId: 3 }]);
    await openUpdatePage(asApi(fake));
    expect(fake.tabs.update).toHaveBeenCalledWith(7, { active: true });
    expect(fake.windows.update).toHaveBeenCalledWith(3, { focused: true });
    expect(fake.tabs.create).not.toHaveBeenCalled();
  });

  it('opens a new tab when the open one cannot be focused', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fake = fakeChrome([{ tabId: 7, windowId: 3 }]);
    fake.tabs.update.mockRejectedValueOnce(new Error('No tab with id: 7'));
    await openUpdatePage(asApi(fake));
    expect(fake.tabs.create).toHaveBeenCalledWith({ url: URL, active: true });
    warn.mockRestore();
  });

  it('opens one tab for two clicks in the same tick', async () => {
    const fake = fakeChrome([]);
    await Promise.all([openUpdatePage(asApi(fake)), openUpdatePage(asApi(fake))]);
    expect(fake.tabs.create).toHaveBeenCalledTimes(1);
    expect(fake.runtime.getContexts).toHaveBeenCalledTimes(1);
  });
});
