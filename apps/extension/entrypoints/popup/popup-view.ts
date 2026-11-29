import type { OverlayState } from '../../src/messages';
import {
  canStart,
  missingRequiredStep,
  type SetupProgress,
  type RequiredSetupStep,
} from '../../src/setup-progress';
import { runsOn, type SiteEnablement } from '../../src/site-enablement';
import type { MeetingSite, MeetingSupport } from '../../src/supported-meeting-url';
import { firstFailure } from './popup-status';

/**
 * Which of its states the popup is in, as a function of what it has read.
 *
 * The popup does one thing per state and never scrolls, so the decision of WHICH
 * thing is the whole of its behaviour, and it lives here rather than in a render
 * function where the only way to check a case is to open the popup in it.
 *
 * The order is the rule:
 *
 * 1. Nothing until the worker has said whether a capture is running. A Start
 *    button painted over a capture that is in fact running is a second capture
 *    one click away.
 * 2. A running capture is always stoppable. Setup, the tab and the site switch
 *    are all questions about STARTING; none of them may hide Stop.
 * 3. Nothing until storage has answered about setup. `undefined` is not "set up"
 *    and it is not "not set up": showing Start in that window would offer a
 *    capture to someone who has not read the recording notice.
 * 4. Setup incomplete: the step that is left, and no way to start.
 * 5. Then the tab: startable, switched off by the reader, or not a call.
 */

export type UnavailableReason = 'notMeeting' | 'zoomDesktop' | 'siteOff';

export type PopupView =
  | { kind: 'pending' }
  | { kind: 'setup'; step: RequiredSetupStep }
  /** `elsewhere`: the popup is open over a tab other than the one captured. */
  | { kind: 'capturing'; elsewhere: boolean; failure?: string }
  | { kind: 'ready'; site: MeetingSite | undefined; failure?: string }
  | {
      kind: 'unavailable';
      reason: UnavailableReason;
      site: MeetingSite | undefined;
      failure?: string;
    };

export interface PopupViewInput {
  /** `undefined` until storage has answered. */
  progress: SetupProgress | undefined;
  /** False until the worker has answered whether a capture is running. */
  captureKnown: boolean;
  overlay: OverlayState | undefined;
  /** `undefined` until the active tab and the site switches have been read. */
  tab: { support: MeetingSupport; site: MeetingSite | undefined } | undefined;
  enablement: SiteEnablement;
  /**
   * The capture runs in a tab other than the one under the popup. False when the
   * captured tab is not known: "this call" is then the likelier truth, since a
   * capture is started from the tab it records.
   */
  captureElsewhere?: boolean;
}

export function popupView({
  progress,
  captureKnown,
  overlay,
  tab,
  enablement,
  captureElsewhere = false,
}: PopupViewInput): PopupView {
  if (!captureKnown) return { kind: 'pending' };

  const failure = firstFailure(overlay);
  const withFailure = <T extends object>(view: T): T & { failure?: string } =>
    failure === undefined ? view : { ...view, failure };

  if (overlay?.capturing) {
    return withFailure({ kind: 'capturing' as const, elsewhere: captureElsewhere });
  }

  if (progress === undefined) return { kind: 'pending' };
  if (!canStart(progress)) {
    // `canStart` false means one of the two required steps is open, so this is
    // never null here; the fallback only satisfies the type.
    return { kind: 'setup', step: missingRequiredStep(progress) ?? 'notice' };
  }

  if (tab === undefined) return { kind: 'pending' };
  const { support, site } = tab;

  // Switched off outranks "wrong kind of tab": a Zoom page the reader turned
  // Chatofy off for is answered by the switch they can reach, not by the client.
  if (site !== undefined && !runsOn(enablement, site)) {
    return withFailure({ kind: 'unavailable' as const, reason: 'siteOff' as const, site });
  }
  if (support.ok && runsOn(enablement, site)) {
    return withFailure({ kind: 'ready' as const, site });
  }
  return withFailure({
    kind: 'unavailable' as const,
    reason: support.kind === 'action' ? ('zoomDesktop' as const) : ('notMeeting' as const),
    site,
  });
}
