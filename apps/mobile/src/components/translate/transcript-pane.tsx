/**
 * One scrolling pane of the conversation: every block in the reader's order, then the
 * turn still being spoken, typed in at web's pace.
 *
 * It follows the conversation — the bottom when oldest-first, the top when turned over
 * — until the reader drags away, and picks it up again when they come back to that
 * edge. Free scroll never follows. Before the first turn it says what will show up
 * there: per side in a split, one sentence when there is one pane.
 */

import { useRef } from 'react';
import { FlatList, View } from 'react-native';
import { Text } from '@/components/ui/text';
import { useT } from '@/i18n/locale-provider';
import type { ReadingFont } from '@/translate/reading-appearance';
import type { ReadingStyle } from '@/translate/reading-style';
import {
  orderedRows,
  visibleLiveLines,
  type LiveLine,
  type TranscriptBlock,
  type TranscriptSide,
} from '@/translate/transcript-blocks';
import { useSmoothTextReveal } from '@/translate/use-smooth-text-reveal';
import { SchemeIsland } from './scheme-island';
import { TranscriptBlockView, fontFamilyOf } from './transcript-block-view';

const AT_EDGE_SLOP = 48;

type Row = { kind: 'block'; block: TranscriptBlock } | { kind: 'live'; line: LiveLine };

export interface TranscriptPaneProps {
  side: TranscriptSide;
  /** The scroll region's name for a screen reader. */
  label: string;
  blocks: readonly TranscriptBlock[];
  live: readonly LiveLine[];
  reading: ReadingStyle;
  font: ReadingFont;
  speakerLabels: boolean;
  newestFirst: boolean;
  freeScroll: boolean;
  running: boolean;
  /** Present on the one pane that attributes. */
  onSpeaker?: (block: TranscriptBlock) => void;
}

function emptyText(t: ReturnType<typeof useT>, side: TranscriptSide, running: boolean): string {
  if (side === 'source') return t('web.translate.panelSourceEmpty');
  if (side === 'target') return t('web.translate.panelTargetEmpty');
  return `${t(running ? 'web.translate.transcriptListening' : 'web.translate.transcriptEmpty')} ${t('web.translate.transcriptAttribution')}`;
}

export function TranscriptPane({
  side,
  label,
  blocks,
  live,
  reading,
  font,
  speakerLabels,
  newestFirst,
  freeScroll,
  running,
  onSpeaker,
}: TranscriptPaneProps) {
  const t = useT();
  const listRef = useRef<FlatList<Row>>(null);
  // Only a drag unpins: the list's own scroll to the edge lags new content, and must not.
  const pinnedRef = useRef(true);
  const rows = orderedRows<Row>(
    blocks.map((block) => ({ kind: 'block', block })),
    visibleLiveLines(live, side).map((line) => ({ kind: 'live', line })),
    newestFirst,
  );

  const follow = () => {
    if (freeScroll || !pinnedRef.current) return;
    if (newestFirst) listRef.current?.scrollToOffset({ offset: 0, animated: true });
    else listRef.current?.scrollToEnd({ animated: true });
  };

  return (
    // The ground and its scheme belong to the pane, so a forced dark ground carries the
    // dark theme's ink on every line of it.
    <SchemeIsland
      scheme={reading.scheme}
      className="flex-1"
      style={reading.ground ? { backgroundColor: reading.ground } : undefined}
    >
      <FlatList
        ref={listRef}
        data={rows}
        accessibilityLabel={label}
        keyExtractor={(row) => (row.kind === 'block' ? row.block.key : `live-${row.line.key}`)}
        onContentSizeChange={() => {
          // An emptied list is a new conversation, whatever was read back in the last one.
          if (rows.length === 0) pinnedRef.current = true;
          follow();
        }}
        onScrollBeginDrag={() => {
          pinnedRef.current = false;
        }}
        onScroll={({ nativeEvent: { contentOffset, contentSize, layoutMeasurement } }) => {
          const atEdge = newestFirst
            ? contentOffset.y <= AT_EDGE_SLOP
            : contentOffset.y + layoutMeasurement.height >= contentSize.height - AT_EDGE_SLOP;
          if (atEdge) pinnedRef.current = true;
        }}
        scrollEventThrottle={100}
        contentContainerClassName={rows.length === 0 ? 'grow justify-center px-4' : 'px-4 pb-4'}
        ItemSeparatorComponent={() => <View className="h-px bg-border" />}
        ListEmptyComponent={
          <Text className="text-center text-muted-foreground">{emptyText(t, side, running)}</Text>
        }
        renderItem={({ item }) =>
          item.kind === 'block' ? (
            <TranscriptBlockView
              block={item.block}
              side={side}
              reading={reading}
              font={font}
              speakerLabels={speakerLabels}
              {...(onSpeaker ? { onSpeaker: () => onSpeaker(item.block) } : {})}
            />
          ) : (
            <LiveLineView line={item.line} side={side} reading={reading} font={font} />
          )
        }
      />
    </SchemeIsland>
  );
}

/**
 * The turn being spoken, with web's pacing: the words at the recogniser's rhythm, the
 * translation holding its last guess while a new, shorter one streams in. Drawn in
 * `prose` until it settles.
 */
function LiveLineView({
  line,
  side,
  reading,
  font,
}: {
  line: LiveLine;
  side: TranscriptSide;
  reading: ReadingStyle;
  font: ReadingFont;
}) {
  const source = useSmoothTextReveal(line.sourceText, { initialIntervalMs: 300 });
  const translation = useSmoothTextReveal(line.translation, {
    initialIntervalMs: 120,
    holdWhileShorter: true,
    maxGraphemesPerFrame: 4,
  });
  const fontFamily = fontFamilyOf(font);
  const align = { textAlign: reading.textAlign } as const;
  return (
    <View className="gap-2 py-4">
      {side !== 'target' && source ? (
        <Text className="italic text-prose" style={[reading.source, align, { fontFamily }]}>
          {source}
        </Text>
      ) : null}
      {side !== 'source' && translation ? (
        <Text
          className="text-prose"
          style={[{ ...reading.target, color: undefined }, align, { fontFamily }]}
        >
          {translation}
        </Text>
      ) : null}
    </View>
  );
}
