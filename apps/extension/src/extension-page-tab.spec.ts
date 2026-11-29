import { describe, expect, it, vi } from 'vitest';
import { openExtensionPage, openUpdatePage, type ExtensionTabApi } from './extension-page-tab';

const URL = 'chrome-extension://enpjmmejnkgfekgcbohgjcbbhckngham/update.html';

function fakeChrome(open: Array<{ tabId: number; windowId: number; documentUrl?: string }>) {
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
const asApi = (fake: ReturnType<typeof fakeChrome>) => fake as unknown as ExtensionTabApi;

describe('openUpdatePage', () => {
  it('opens the page in a new tab when none is open', async () => {
    const fake = fakeChrome([]);
    await openUpdatePage(asApi(fake));
    expect(fake.runtime.getContexts).toHaveBeenCalledWith({ contextTypes: ['TAB'] });
    expect(fake.tabs.create).toHaveBeenCalledWith({ url: URL, active: true });
  });

  it('focuses the update page already open instead of opening a second', async () => {
    const fake = fakeChrome([{ tabId: 7, windowId: 3, documentUrl: URL }]);
    await openUpdatePage(asApi(fake));
    expect(fake.tabs.update).toHaveBeenCalledWith(7, { active: true });
    expect(fake.windows.update).toHaveBeenCalledWith(3, { focused: true });
    expect(fake.tabs.create).not.toHaveBeenCalled();
  });

  it('opens a new tab when the open one cannot be focused', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fake = fakeChrome([{ tabId: 7, windowId: 3, documentUrl: URL }]);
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

  it('ignores open tabs of other extension pages', async () => {
    const fake = fakeChrome([
      { tabId: 9, windowId: 3, documentUrl: URL.replace('update', 'options') },
    ]);
    await openUpdatePage(asApi(fake));
    expect(fake.tabs.update).not.toHaveBeenCalled();
    expect(fake.tabs.create).toHaveBeenCalledWith({ url: URL, active: true });
  });

  it('moves an open page to the asked-for section instead of opening a second', async () => {
    const welcome = URL.replace('update', 'welcome');
    const fake = fakeChrome([{ tabId: 4, windowId: 2, documentUrl: `${welcome}#notice` }]);
    await openExtensionPage('welcome.html', 'signIn', asApi(fake));
    expect(fake.tabs.update).toHaveBeenCalledWith(4, { active: true, url: `${welcome}#signIn` });
    expect(fake.tabs.create).not.toHaveBeenCalled();
  });
});

describe('openExtensionPage', () => {
  const WELCOME = 'chrome-extension://enpjmmejnkgfekgcbohgjcbbhckngham/welcome.html';

  it('honours a later section asked for while the page is still opening', async () => {
    const fake = fakeChrome([]);
    fake.tabs.create.mockImplementation(() => Promise.resolve({ id: 11 }));

    await Promise.all([
      openExtensionPage('welcome.html', 'signIn', asApi(fake)),
      openExtensionPage('welcome.html', 'notice', asApi(fake)),
    ]);

    expect(fake.tabs.create).toHaveBeenCalledTimes(1);
    expect(fake.tabs.create).toHaveBeenCalledWith({ url: `${WELCOME}#signIn`, active: true });
    expect(fake.tabs.update).toHaveBeenLastCalledWith(11, {
      active: true,
      url: `${WELCOME}#notice`,
    });
  });

  it('joins the open under way when the later call names no section', async () => {
    const fake = fakeChrome([]);
    fake.tabs.create.mockImplementation(() => Promise.resolve({ id: 11 }));

    await Promise.all([
      openExtensionPage('welcome.html', 'notice', asApi(fake)),
      openExtensionPage('welcome.html', undefined, asApi(fake)),
    ]);

    expect(fake.tabs.create).toHaveBeenCalledTimes(1);
    expect(fake.tabs.update).not.toHaveBeenCalled();
  });
});
