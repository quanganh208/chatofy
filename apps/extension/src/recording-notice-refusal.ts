import type { OverlayState } from './messages';
import { t } from './i18n';

/**
 * Refusing a start before the recording notice has been read.
 *
 * The popup offers no Start until the notice is acknowledged, but the popup is
 * one route of five: the keyboard shortcut, the context menu and the overlay's
 * own button reach the worker without it, and so does a settings reopen. The
 * worker's `startCapture` is the choke point all of them share, so the gate is
 * there and this is what it does when it shuts: the welcome page opened on the
 * notice, and a line in the asking tab's overlay saying why nothing started.
 *
 * Kept out of `entrypoints/`, which the unit suite does not cover, for the same
 * reason as the signed-out refusal it mirrors (`overlay-sign-in.ts`).
 */

/** What the refusal needs from the worker. */
export interface UnreadNoticeRefusalDeps {
  /** The tab the publisher renders to, or null. */
  capturedTabId: number | null;
  /** Write the line into the publisher's capture slot and push it, opened. */
  publishCaptureError: (message: string, once: Pick<OverlayState, 'expand'>) => void;
  /** Push a render to one tab. Must not reject: a tab with no listener is normal. */
  render: (tabId: number, state: OverlayState) => void;
  /** What an overlay on a tab nobody is capturing shows. */
  idleState: () => OverlayState;
  /** Open (or focus) the welcome page at its notice step. */
  openNotice: () => Promise<void>;
}

/** The line the refused tab's overlay shows. */
export function unreadNoticeMessage(): string {
  return t('extension.error.readNoticeFirst');
}

/**
 * Answer a start refused because the recording notice is unread.
 *
 * The welcome page is the fix, so it is opened whichever route asked: the
 * shortcut and the menu have no surface of their own. The overlay line is the
 * explanation, opened rather than left behind a collapsed pill. As with the
 * signed-out refusal, the captured tab goes through the publisher, whose state
 * (a finished meeting's transcript, or an indicator held up while a restarted
 * worker asks whether a capture still runs) a direct idle render would wipe.
 */
export function refuseUnreadNoticeStart(tabId: number, deps: UnreadNoticeRefusalDeps): void {
  void deps.openNotice().catch((error: unknown) => {
    console.warn('[chatofy] could not open the recording notice', error);
  });
  const message = unreadNoticeMessage();
  if (tabId === deps.capturedTabId) {
    deps.publishCaptureError(message, { expand: true });
    return;
  }
  deps.render(tabId, { ...deps.idleState(), errors: { capture: message }, expand: true });
}

/**
 * Whether a start may go ahead as far as the notice is concerned, refusing it
 * when it may not.
 *
 * Fails closed: a read that rejects is passed to the caller rather than read as
 * "seen", so the start ends with the worker's failure line and nothing has been
 * captured.
 */
export async function noticeAdmitsStart(
  tabId: number,
  deps: UnreadNoticeRefusalDeps & { noticeSeen: () => Promise<boolean> },
): Promise<boolean> {
  if (await deps.noticeSeen()) return true;
  refuseUnreadNoticeStart(tabId, deps);
  return false;
}
