import type { OverlayState } from '../../src/messages';
import { t } from '../../src/i18n';

/**
 * The popup's sentences about a capture, as functions rather than writes.
 *
 * Which STATE the popup is in is `popup-view.ts`; this is what it says inside
 * one: the first failure there is, and what a running capture is doing.
 */

/** The first failure there is, named by which leg it belongs to. */
export function firstFailure(overlay: OverlayState | undefined): string | undefined {
  const errors = overlay?.errors;
  if (!errors) return undefined;
  if (errors.capture) return errors.capture;
  if (errors.inbound) return t('extension.status.meetingAudioError', { error: errors.inbound });
  if (errors.outbound) return t('extension.status.microphoneError', { error: errors.outbound });
  if (errors.relay) return t('extension.status.microphoneError', { error: errors.relay });
  return undefined;
}

/**
 * What a running capture is doing, in one line under the call's name, or
 * nothing when there is nothing to add to the header chip.
 *
 * The outbound leg is the part worth saying: "for you only" and "into the call"
 * are two different promises about who hears the reader's translated voice.
 *
 * Over another tab the line says where the call is, because the chip alone
 * would let the reader take the tab in front of them for the one recorded.
 */
export function capturingDetail(
  overlay: OverlayState | undefined,
  elsewhere: boolean,
): string | undefined {
  if (elsewhere) {
    return overlay?.outbound === 'monitor'
      ? t('extension.status.capturingElsewhereForYou')
      : t('extension.status.capturingElsewhere');
  }
  if (overlay?.outbound === 'monitor') return t('extension.status.capturingForYou');
  if (overlay?.outbound === 'sending') return t('extension.status.capturingIntoMeeting');
  return undefined;
}
