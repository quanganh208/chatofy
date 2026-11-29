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

/**
 * The overlay is opened with the render message the worker already uses for
 * exactly this (`OverlayState.expand`), carrying the worker's CURRENT state —
 * asked for again here, not the copy from when the popup opened — so the page
 * is told nothing the worker would not have told it. Sent only to the tab the
 * worker says it is capturing: the state says "recording", and sending it to any
 * other tab would put a recording indicator on a call nobody is recording.
 *
 * The message goes before the tab is focused, because focusing another tab
 * closes this popup and anything still waiting to run with it.
 *
 * Returns false when there is no captured tab to show.
 */
export async function showTranslationPanel(): Promise<boolean> {
  const stored = await chrome.storage.session.get(CAPTURED_TAB_KEY);
  const tabId: unknown = stored[CAPTURED_TAB_KEY];
  if (typeof tabId !== 'number') return false;

  const state = await chrome.runtime.sendMessage<ExtensionMessage, OverlayState | undefined>({
    to: 'worker',
    type: 'query',
  });
  // A capture that ended between the popup opening and this click: there is no
  // panel to open, and a "capturing" render now would be the false indicator.
  if (!state?.capturing) return false;

  const render: ExtensionMessage = {
    to: 'content',
    type: 'render',
    state: { ...state, expand: true },
  };
  await chrome.tabs.sendMessage(tabId, render);
  const tab = await chrome.tabs.update(tabId, { active: true });
  if (tab?.windowId !== undefined) await chrome.windows.update(tab.windowId, { focused: true });
  return true;
}
