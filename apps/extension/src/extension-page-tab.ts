/**
 * Opening one of the extension's own pages in a tab, or bringing back the one
 * already open.
 *
 * Two update pages would be two installs racing over the same folder, and a second
 * welcome or settings tab is clutter besides. `runtime.getContexts` finds this
 * extension's own open pages without the `tabs` permission that `tabs.query` would
 * need to read their URLs.
 *
 * A page can be opened at a section (`welcome.html#signIn`). The lookup matches on
 * the page without its hash, so an open welcome tab on another step is reused and
 * moved to the asked-for step instead of a second one opening.
 */

export const UPDATE_PAGE = 'update.html';
export const WELCOME_PAGE = 'welcome.html';
export const OPTIONS_PAGE = 'options.html';

/** The slice of `chrome` this needs, so the spec can hand in a fake. */
export interface ExtensionTabApi {
  runtime: Pick<typeof chrome.runtime, 'getURL' | 'getContexts'>;
  tabs: Pick<typeof chrome.tabs, 'create' | 'update'>;
  windows: Pick<typeof chrome.windows, 'update'>;
}

/**
 * The open in progress per page, shared by every call that arrives before it
 * settles. Two clicks in the same tick would otherwise both look before either tab
 * exists, and both open one.
 */
const inFlight = new Map<string, Promise<void>>();

export function openExtensionPage(
  page: string,
  hash?: string,
  api: ExtensionTabApi = chrome,
): Promise<void> {
  let open = inFlight.get(page);
  if (!open) {
    open = openOrFocus(page, hash, api).finally(() => inFlight.delete(page));
    inFlight.set(page, open);
  }
  return open;
}

export function openUpdatePage(api: ExtensionTabApi = chrome): Promise<void> {
  return openExtensionPage(UPDATE_PAGE, undefined, api);
}

async function openOrFocus(page: string, hash: string | undefined, api: ExtensionTabApi) {
  const base = api.runtime.getURL(page);
  const url = hash ? `${base}#${hash}` : base;
  try {
    const contexts = await api.runtime.getContexts({ contextTypes: ['TAB'] });
    const open = contexts.find(
      (context) => context.documentUrl !== undefined && context.documentUrl.split('#')[0] === base,
    );
    if (open && open.tabId >= 0) {
      await api.tabs.update(open.tabId, hash ? { active: true, url } : { active: true });
      if (open.windowId >= 0) await api.windows.update(open.windowId, { focused: true });
      return;
    }
  } catch (error) {
    // The tab closed between the lookup and the focus, or the lookup failed: a new
    // tab is the right answer either way.
    console.warn(`[chatofy] could not focus the open ${page}`, error);
  }
  await api.tabs.create({ url, active: true });
}
