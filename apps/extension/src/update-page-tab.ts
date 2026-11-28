/**
 * Opening the update page from the popup, or bringing back the one already open.
 *
 * Two update pages would be two installs racing over the same folder, and a second
 * tab is clutter besides. `runtime.getContexts` finds this extension's own open pages
 * without the `tabs` permission that `tabs.query` would need to read their URLs.
 */

export const UPDATE_PAGE = 'update.html';

/** The slice of `chrome` this needs, so the spec can hand in a fake. */
export interface UpdateTabApi {
  runtime: Pick<typeof chrome.runtime, 'getURL' | 'getContexts'>;
  tabs: Pick<typeof chrome.tabs, 'create' | 'update'>;
  windows: Pick<typeof chrome.windows, 'update'>;
}

/**
 * The open in progress, shared by every call that arrives before it settles. Two
 * clicks in the same tick would otherwise both look before either tab exists, and
 * both open one.
 */
let inFlight: Promise<void> | null = null;

export function openUpdatePage(api: UpdateTabApi = chrome): Promise<void> {
  inFlight ??= openOrFocus(api).finally(() => {
    inFlight = null;
  });
  return inFlight;
}

async function openOrFocus(api: UpdateTabApi): Promise<void> {
  const url = api.runtime.getURL(UPDATE_PAGE);
  try {
    const [open] = await api.runtime.getContexts({
      contextTypes: ['TAB'],
      documentUrls: [url],
    });
    if (open && open.tabId >= 0) {
      await api.tabs.update(open.tabId, { active: true });
      if (open.windowId >= 0) await api.windows.update(open.windowId, { focused: true });
      return;
    }
  } catch (error) {
    // The tab closed between the lookup and the focus, or the lookup failed: a new
    // tab is the right answer either way.
    console.warn('[chatofy] could not focus the open update page', error);
  }
  await api.tabs.create({ url, active: true });
}
