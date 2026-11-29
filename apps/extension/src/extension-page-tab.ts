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

/** An open in progress: the section it opens at, and the tab it settles on. */
interface Opening {
  hash: string | undefined;
  tabId: Promise<number | undefined>;
}

/**
 * The open in progress per page, shared by every call that arrives before it
 * settles. Two clicks in the same tick would otherwise both look before either tab
 * exists, and both open one.
 *
 * A later call for another section is not dropped: it waits for that tab and
 * moves it to its own section, so the last call says where the page ends up.
 */
const inFlight = new Map<string, Opening>();

export function openExtensionPage(
  page: string,
  hash?: string,
  api: ExtensionTabApi = chrome,
): Promise<void> {
  const current = inFlight.get(page);
  // No section asks only for the page, which the open under way already brings.
  if (current && (hash === undefined || hash === current.hash)) {
    return current.tabId.then(() => undefined);
  }
  const tabId = current
    ? current.tabId
        .catch(() => undefined)
        .then((opened) =>
          opened === undefined ? openOrFocus(page, hash, api) : moveTo(opened, page, hash, api),
        )
    : openOrFocus(page, hash, api);
  const entry: Opening = { hash, tabId };
  inFlight.set(page, entry);
  void tabId
    .catch(() => undefined)
    .then(() => {
      if (inFlight.get(page) === entry) inFlight.delete(page);
    });
  return tabId.then(() => undefined);
}

export function openUpdatePage(api: ExtensionTabApi = chrome): Promise<void> {
  return openExtensionPage(UPDATE_PAGE, undefined, api);
}

function pageUrl(page: string, hash: string | undefined, api: ExtensionTabApi): string {
  const base = api.runtime.getURL(page);
  return hash ? `${base}#${hash}` : base;
}

/** Move the tab an earlier call just opened to this call's section. */
async function moveTo(
  tabId: number,
  page: string,
  hash: string | undefined,
  api: ExtensionTabApi,
): Promise<number | undefined> {
  try {
    await api.tabs.update(tabId, { active: true, url: pageUrl(page, hash, api) });
    return tabId;
  } catch (error) {
    // Closed in the meantime: open the page afresh.
    console.warn(`[chatofy] could not move the open ${page}`, error);
    return openOrFocus(page, hash, api);
  }
}

/** Focus the page's open tab, or open one. Resolves to the tab it settled on. */
async function openOrFocus(
  page: string,
  hash: string | undefined,
  api: ExtensionTabApi,
): Promise<number | undefined> {
  const base = api.runtime.getURL(page);
  const url = pageUrl(page, hash, api);
  try {
    const contexts = await api.runtime.getContexts({ contextTypes: ['TAB'] });
    const open = contexts.find(
      (context) => context.documentUrl !== undefined && context.documentUrl.split('#')[0] === base,
    );
    if (open && open.tabId >= 0) {
      await api.tabs.update(open.tabId, hash ? { active: true, url } : { active: true });
      if (open.windowId >= 0) await api.windows.update(open.windowId, { focused: true });
      return open.tabId;
    }
  } catch (error) {
    // The tab closed between the lookup and the focus, or the lookup failed: a new
    // tab is the right answer either way.
    console.warn(`[chatofy] could not focus the open ${page}`, error);
  }
  const created = await api.tabs.create({ url, active: true });
  return created.id;
}
