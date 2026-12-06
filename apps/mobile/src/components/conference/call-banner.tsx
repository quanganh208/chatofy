/**
 * The call's one-line status readouts under the header, as on web: connecting,
 * reconnecting (attempt n of cap), waiting for others, audio-only after a camera
 * refusal — and, separately, translation having ended for good while the call goes on.
 * Readouts, never controls.
 */

import type { Translate } from '@chatofy/i18n';
import { Text } from '@/components/ui/text';
import type { ConferenceLegEndReason } from '@chatofy/realtime-client';
import type { ConferenceErrorReason } from '@/conference/conference-call-outcome';

interface CallBannerProps {
  t: Translate;
  status: string;
  reconnectAttempt: number;
  reconnectCap: number;
  peerCount: number;
  errorReason: ConferenceErrorReason | undefined;
  translationEnded: ConferenceLegEndReason | null;
}

export function CallBanner({
  t,
  status,
  reconnectAttempt,
  reconnectCap,
  peerCount,
  errorReason,
  translationEnded,
}: CallBannerProps) {
  const banner =
    status === 'connecting'
      ? t('common.conference.connecting')
      : status === 'reconnecting'
        ? t('common.conference.reconnecting', { attempt: reconnectAttempt, cap: reconnectCap })
        : status === 'in-call' && peerCount === 0
          ? t('common.conference.waiting')
          : errorReason === 'audio-only'
            ? t('common.conference.permissionDeniedAudioOnly')
            : undefined;
  return (
    <>
      {banner ? <Readout text={banner} /> : null}
      {translationEnded ? (
        <Readout
          text={t(
            translationEnded === 'credits_exhausted'
              ? 'common.conference.translationEndedNoCredits'
              : 'common.conference.translationEnded',
          )}
        />
      ) : null}
    </>
  );
}

function Readout({ text }: { text: string }) {
  return (
    <Text className="px-4 py-2 text-center text-sm text-prose" accessibilityLiveRegion="polite">
      {text}
    </Text>
  );
}
