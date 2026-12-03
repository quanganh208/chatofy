import { openExtensionPage } from './extension-page-tab';
import { t } from './i18n';
/**
 * Whether Chrome has granted this extension the microphone, and how to ask for it.
 *
 * The manifest cannot grant it. `audioCapture` looks like the permission for this
 * and is a Chrome App one — an extension that declares it is told "only allowed
 * for packaged apps" and given nothing. There is no extension equivalent. The only
 * grant that exists is the one a user hands to Chrome's own prompt.
 *
 * The offscreen document, which is where every microphone in this extension is
 * actually opened, cannot raise that prompt: it has no window, so
 * `getUserMedia({ audio })` there is refused outright rather than asked about. What
 * it does inherit is the answer, because Chrome stores the grant against the
 * `chrome-extension://<id>` origin and every page of this extension shares it. So
 * the prompt is raised once by a page that has a window, and the offscreen document
 * reuses that grant for every meeting afterwards.
 *
 * That page is a TAB, never the popup. A popup closes the moment it loses focus and
 * Chrome's prompt takes focus, so asking from there dismisses the question instead
 * of answering it.
 */

/** The page that raises the prompt. Built from `entrypoints/microphone/`. */
const PERMISSION_PAGE = 'microphone.html';

/**
 * What to say when the microphone was refused, wherever that surfaces.
 *
 * One string because two surfaces report it — the popup before a capture starts and
 * the overlay when one fails mid-meeting — and a user who reads both should not have
 * to work out that they describe the same missing grant.
 *
 * It names both places that can raise the prompt, each by the label its own button
 * carries: the popup over a call tab says "Allow", the settings page, under
 * Translation, says "Allow microphone".
 */
export function microphoneBlockedMessage(): string {
  return t('extension.error.microphoneBlocked', {
    popupAllow: t('extension.popup.allowMicrophone'),
    action: t('extension.settings.allowMicrophone'),
    translation: t('extension.options.translation'),
  });
}

/**
 * Ask Chrome, from any extension page or the service worker.
 *
 * The worker's answer is the extension origin's grant, the same one every page
 * reads, and it is what the overlay is told: a content script's own
 * `navigator.permissions` answers for the meeting's origin instead.
 */
export async function microphonePermission(): Promise<PermissionState> {
  try {
    const status = await navigator.permissions.query({
      // Not in the DOM typings' `PermissionName` union, though Chrome has
      // supported it for years.
      name: 'microphone',
    });
    return status.state;
  } catch {
    // A context that will not answer the query. `prompt` is the safe read: it
    // offers the grant page to someone who may already have granted it, costing a
    // click, where `granted` would hide the only route to fixing a microphone that
    // never opens.
    return 'prompt';
  }
}

/**
 * Open the grant page in a focused tab, or bring back the one already open, so
 * two presses of "Allow microphone" open one tab.
 */
export function openMicrophonePermissionPage(): Promise<void> {
  return openExtensionPage(PERMISSION_PAGE);
}

/**
 * Follow the grant for as long as a page lives: `listener` hears the current
 * state, then every change. Chrome fires the permission's `change` event when
 * the grant page is answered; the state is also re-read whenever this page comes
 * back into view, for a browser that does not fire it. Returns the unsubscribe.
 */
export function followMicrophonePermission(listener: (state: PermissionState) => void): () => void {
  let stopped = false;
  let status: PermissionStatus | undefined;
  const tell = (state: PermissionState) => {
    if (!stopped) listener(state);
  };
  const onChange = () => {
    if (status) tell(status.state);
  };
  void navigator.permissions
    .query({ name: 'microphone' })
    .then((answer) => {
      if (stopped) return;
      status = answer;
      status.addEventListener('change', onChange);
      tell(answer.state);
    })
    // The same safe read as `microphonePermission`.
    .catch(() => tell('prompt'));
  const onVisible = () => {
    if (document.visibilityState === 'visible') void microphonePermission().then(tell);
  };
  document.addEventListener('visibilitychange', onVisible);
  return () => {
    stopped = true;
    status?.removeEventListener('change', onChange);
    document.removeEventListener('visibilitychange', onVisible);
  };
}

/**
 * Follow the grant from a context with no document — the service worker:
 * `listener` hears the current state, then every change Chrome reports.
 * Undefined when the query is refused, which says nothing either way. Returns
 * the unsubscribe.
 */
export function watchMicrophonePermission(
  listener: (state: PermissionState | undefined) => void,
): () => void {
  let stopped = false;
  let status: PermissionStatus | undefined;
  const onChange = () => {
    if (status && !stopped) listener(status.state);
  };
  void navigator.permissions
    .query({ name: 'microphone' })
    .then((answer) => {
      if (stopped) return;
      status = answer;
      status.addEventListener('change', onChange);
      listener(answer.state);
    })
    .catch(() => {
      if (!stopped) listener(undefined);
    });
  return () => {
    stopped = true;
    status?.removeEventListener('change', onChange);
  };
}
