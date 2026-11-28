import type { OverlayState } from './messages';
import { supportOf } from './supported-meeting-url';

/**
 * Signing in from the overlay, and keeping every overlay honest about whether
 * this browser is signed in.
 *
 * The overlay used to offer Start to someone signed out, and the capture then
 * failed on its first step with "sign in first" — the right sentence, arriving
 * after the meeting tab had already been captured for nothing. The overlay now
 * offers sign-in in that state instead, and the worker re-renders every meeting
 * tab when the session starts or ends, so the button flips without a reload.
 *
 * Pure, and kept out of `entrypoints/`, which the unit suite does not cover: the
 * sender check is the part that must not regress silently.
 */

/**
 * Whether the overlay should offer sign-in in place of Start.
 *
 * Never while capturing. The panel's capture row is also where the recording is
 * stopped, and a session ending mid-call must not take the Stop button away
 * from a meeting that is still being recorded.
 */
export function offersSignIn(state: Pick<OverlayState, 'capturing' | 'signedIn'>): boolean {
  return state.signedIn === false && !state.capturing;
}

/** The parts of a `chrome.runtime.MessageSender` the check reads. */
export interface OverlaySenderInfo {
  id?: string;
  tab?: { id?: number };
  frameId?: number;
  url?: string;
}

/**
 * Whether a message came from this extension's own overlay.
 *
 * `onMessage` already hears only this extension's contexts, so the id check is
 * the belt to that braces. What the rest rules out is every other context that
 * can send the same message: the popup and the offscreen document have no tab,
 * and the overlay is a top-frame content script on a meeting page, so a sender
 * anywhere else is not the overlay asking.
 */
export function isOverlaySender(sender: OverlaySenderInfo, extensionId: string): boolean {
  if (sender.id !== extensionId) return false;
  if (typeof sender.tab?.id !== 'number') return false;
  if (sender.frameId !== 0) return false;
  return supportOf(sender.url).ok;
}

/** What the re-render needs from the worker. */
export interface OverlayBroadcastDeps {
  /** Every open tab on a meeting page, whether or not its overlay is mounted. */
  meetingTabIds: () => Promise<number[]>;
  /** The tab the publisher renders to, or null. */
  capturedTabId: number | null;
  /** Re-send the published state to the captured tab. */
  republish: () => void;
  /** Push a render to one tab. Must not reject: a tab with no listener is normal. */
  render: (tabId: number, state: OverlayState) => void;
  /** What an overlay on a tab nobody is capturing shows. */
  idleState: () => OverlayState;
}

/**
 * Re-render every overlay after something they all show has changed.
 *
 * The captured tab keeps the publisher's state, transcript and indicator
 * included; every other meeting tab gets the idle state a `query` from it
 * would have been answered with. A failed tab lookup re-renders the captured
 * tab only, which is the one with the most to lose from a stale render.
 */
export async function rebroadcastOverlays(deps: OverlayBroadcastDeps): Promise<void> {
  if (deps.capturedTabId !== null) deps.republish();
  const tabIds = await deps.meetingTabIds().catch(() => []);
  for (const tabId of tabIds) {
    if (tabId !== deps.capturedTabId) deps.render(tabId, deps.idleState());
  }
}

/** What the signed-out refusal needs from the worker. */
export interface SignedOutRefusalDeps {
  capturedTabId: number | null;
  republish: (once: Pick<OverlayState, 'expand'>) => void;
  render: (tabId: number, state: OverlayState) => void;
  idleState: () => OverlayState;
}

/**
 * Answer a start refused for want of a session: that tab's overlay, opened on
 * its sign-in prompt.
 *
 * The captured tab goes through the publisher, never around it. Its state is
 * the publisher's — a finished meeting's transcript, or, in the window after a
 * worker restart, a capture that may still be running and whose indicator the
 * publisher is holding up. A direct idle render would wipe the first and take
 * down the second, which is the one thing the overlay must never do.
 */
export function refuseSignedOutStart(tabId: number, deps: SignedOutRefusalDeps): void {
  if (tabId === deps.capturedTabId) {
    deps.republish({ expand: true });
    return;
  }
  deps.render(tabId, { ...deps.idleState(), expand: true });
}
