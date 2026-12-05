/**
 * The conversation as the reader arranged it, web's transcript panes on a phone:
 * `split` draws the original and the translation as two panes — side by side only
 * where there is room for both (36rem, as on web) and the layout asks for a row,
 * stacked otherwise — and `list` one pane holding both. Translation only is one pane
 * of translations.
 *
 * Exactly one pane attributes speakers (the original in a split, else the only pane),
 * so a tap on a name means one thing. The speaker sheet opens from it.
 */

import { useCallback, useState } from 'react';
import { View } from 'react-native';
import type { AttributionsBySession, SessionSpeaker } from '@chatofy/realtime-client';
import { useT } from '@/i18n/locale-provider';
import { cn } from '@/lib/utils';
import { drawsSplit, type DisplaySettings } from '@/translate/display-settings';
import type { ReadingStyle } from '@/translate/reading-style';
import type { SessionSpeakerActions } from '@/translate/speaker-actions';
import type { LiveLine, TranscriptBlock } from '@/translate/transcript-blocks';
import { SpeakerSheet, type SpeakerTarget } from './speaker-sheet';
import { TranscriptPane } from './transcript-pane';

/** Web's breakpoint for two panes side by side: 36rem. */
const SIDE_BY_SIDE_MIN_WIDTH = 576;

interface TranscriptViewProps {
  blocks: readonly TranscriptBlock[];
  live: readonly LiveLine[];
  display: DisplaySettings;
  reading: ReadingStyle;
  running: boolean;
  speakers: readonly SessionSpeaker[];
  attributions: AttributionsBySession;
  speakerActions: SessionSpeakerActions;
}

export function TranscriptView({
  blocks,
  live,
  display,
  reading,
  running,
  speakers,
  attributions,
  speakerActions,
}: TranscriptViewProps) {
  const t = useT();
  const [width, setWidth] = useState(0);
  const [target, setTarget] = useState<SpeakerTarget | null>(null);

  const common = {
    blocks,
    live,
    reading,
    font: display.appearance.font,
    speakerLabels: display.speakerLabels,
    newestFirst: display.transcriptOrder === 'newest-first',
    freeScroll: display.freeScroll,
    running,
  };
  const openSpeaker = useCallback(
    (block: TranscriptBlock) =>
      setTarget({ sessionIds: block.sessionIds, speakerId: block.speaker?.id ?? null }),
    [],
  );

  const split = drawsSplit(display);
  const sideBySide = split && display.paneLayout === 'row' && width >= SIDE_BY_SIDE_MIN_WIDTH;

  return (
    <View className="flex-1" onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      {split ? (
        <View className={cn('flex-1', sideBySide ? 'flex-row' : 'flex-col')}>
          <TranscriptPane
            {...common}
            side="source"
            label={t('web.translate.paneSource')}
            onSpeaker={openSpeaker}
          />
          <View className={sideBySide ? 'w-px bg-border' : 'h-px bg-border'} />
          <TranscriptPane {...common} side="target" label={t('web.translate.paneTarget')} />
        </View>
      ) : display.translationOnly ? (
        <TranscriptPane
          {...common}
          side="target"
          label={t('web.translate.paneTarget')}
          onSpeaker={openSpeaker}
        />
      ) : (
        <TranscriptPane
          {...common}
          side="both"
          label={t('common.transcript')}
          onSpeaker={openSpeaker}
        />
      )}

      <SpeakerSheet
        target={target}
        speakers={speakers}
        attributions={attributions}
        actions={speakerActions}
        onClose={() => setTarget(null)}
      />
    </View>
  );
}
