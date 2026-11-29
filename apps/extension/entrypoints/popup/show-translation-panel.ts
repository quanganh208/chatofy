import type { ExtensionMessage, OverlayState } from '../../src/messages';

/**
 * "Show translation panel": bring the captured call to the front with its
 * overlay open.
 *
 * The worker keeps which tab it is capturing in `storage.session` under this key
 * (`background.ts`), the one record of it that survives the worker being ended.
 * It is read rather than asked for because the worker has no message that
 * answers it, and the popup is a trusted context that may read session storage.
 * The key is restated here, not imported: `background.ts` is the worker's entry
 * point and importing from it would pull the whole worker into the popup bundle.
 */
const CAPTURED_TAB_KEY = 'chatofy.activeTabId';

/** The tab the worker is capturing, or `undefined` when it has recorded none. */
export async function readCapturedTabId(): Promise<number | undefined> {
  const stored = await chrome.storage.session.get(CAPTURED_TAB_KEY);
  const tabId: unknown = stored[CAPTURED_TAB_KEY];
  return typeof tabId === 'number' ? tabId : undefined;
}

/**
 * The overlay is opened with the content script's own `expand` message, which
 * carries no state: what the panel shows stays whatever the worker last rendered,
 * so the popup cannot put a recording indicator on a page. It is still sent only
 * while the worker says a capture is running, and only to the tab it captures.
 *
 * The message goes before the tab is focused, because focusing another tab
 * closes this popup and anything still waiting to run with it.
 *
 * Returns false when there is no captured tab to show.
 */
export async function showTranslationPanel(): Promise<boolean> {
  const tabId = await readCapturedTabId();
  if (tabId === undefined) return false;

  const state = await chrome.runtime.sendMessage<ExtensionMessage, OverlayState | undefined>({
    to: 'worker',
    type: 'query',
  });
  // A capture that ended between the popup opening and this click: there is no
  // panel to open, and a "capturing" render now would be the false indicator.
  if (!state?.capturing) return false;

  const expand: ExtensionMessage = { to: 'content', type: 'expand' };
  // Not fatal: a tab with no listener (reloaded, its content script not back
  // yet) still holds the call, and bringing it forward is most of the answer.
  await chrome.tabs.sendMessage(tabId, expand).catch((error: unknown) => {
    console.warn('[chatofy] could not open the translation panel', error);
  });
  const tab = await chrome.tabs.update(tabId, { active: true });
  if (tab?.windowId !== undefined) await chrome.windows.update(tab.windowId, { focused: true });
  return true;
}
