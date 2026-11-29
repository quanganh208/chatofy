import type { OverlaySenderInfo } from './overlay-sign-in';

/**
 * Whether a message came from one of this extension's own pages — the
 * offscreen document, the popup — and from that page only.
 *
 * `onMessage` hears every context of the extension, and the id alone admits all
 * of them: the popup, Settings, Welcome, the update page and the offscreen
 * document look the same to it. A message only one of them legitimately sends
 * is checked against that page's URL as well. Pages have no tab, so a sender
 * with one is a content script whatever its URL says. The query and the hash
 * are ignored: they are the page's own state, not a different page.
 *
 * `pageUrl` is the page's full URL, `chrome.runtime.getURL('offscreen.html')`.
 */
export function isExtensionPageSender(
  sender: OverlaySenderInfo,
  extensionId: string,
  pageUrl: string,
): boolean {
  if (sender.id !== extensionId) return false;
  if (sender.tab !== undefined) return false;
  if (typeof sender.url !== 'string') return false;
  let actual: URL;
  let expected: URL;
  try {
    actual = new URL(sender.url);
    expected = new URL(pageUrl);
  } catch {
    return false;
  }
  // Not `origin`: a `chrome-extension:` URL's is "null" outside Chrome, which
  // would make every extension the same one.
  return (
    actual.protocol === expected.protocol &&
    actual.host === expected.host &&
    actual.pathname === expected.pathname
  );
}
