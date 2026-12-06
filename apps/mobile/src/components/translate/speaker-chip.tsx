/**
 * Who said a block, on the block: web's speaker chip. A confirmed name sits on a solid
 * hairline, a machine suggestion on a dashed one in italics, a turn still being placed
 * on a dotted one, and a turn nobody named asks the question. Every state is a button:
 * a person may answer at any time, and their answer is final.
 *
 * Pressing it opens the speaker sheet (web's picker and manager faces), since a row of
 * badges that grows under a finger does not fit a phone's line. Where the pane cannot
 * attribute (the second pane of a split), it is the plain label web draws there.
 */

import { Pressable } from 'react-native';
import type { AttributionOrigin, SessionSpeaker } from '@chatofy/realtime-client';
import { Text } from '@/components/ui/text';
import { useT } from '@/i18n/locale-provider';
import { cn } from '@/lib/utils';

const CHIP_TONE: Record<AttributionOrigin, string> = {
  confirmed: 'border-border',
  suggested: 'border-border border-dashed',
  pending: 'border-border border-dotted',
  fallback: 'border-transparent',
};

interface SpeakerChipProps {
  speaker: SessionSpeaker | null;
  origin: AttributionOrigin;
  /** The reader's speaker ink, or null for the token's. */
  color: string | null;
  /** Absent: the plain label of a pane that does not attribute. */
  onPress?: () => void;
}

export function SpeakerChip({ speaker, origin, color, onPress }: SpeakerChipProps) {
  const t = useT();
  const provisional = origin === 'suggested' || origin === 'pending';
  const ink = color ? { color } : undefined;

  if (!onPress) {
    if (!speaker) return null;
    return (
      <Text
        className={cn('text-sm font-medium text-muted-foreground', provisional && 'italic')}
        style={ink}
      >
        {speaker.label}
      </Text>
    );
  }

  const label = speaker
    ? speaker.label
    : origin === 'pending'
      ? t('web.translate.speakerPending')
      : t('web.translate.speakerUnknown');
  const spoken = speaker
    ? t('web.translate.speakerChange', { name: speaker.label })
    : origin === 'pending'
      ? t('web.translate.speakerPendingAria')
      : t('web.translate.speakerAsk');

  return (
    // The pill is drawn small; the press area is the 48px target around it.
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={spoken}
      hitSlop={12}
      className="self-start"
    >
      {({ pressed }) => (
        <Text
          className={cn(
            'rounded-full border px-3 py-1 text-sm font-medium',
            CHIP_TONE[origin],
            speaker && origin === 'confirmed' ? 'text-foreground' : 'text-muted-foreground',
            provisional && 'italic',
            pressed && 'bg-muted',
          )}
          style={ink}
        >
          {label}
        </Text>
      )}
    </Pressable>
  );
}
