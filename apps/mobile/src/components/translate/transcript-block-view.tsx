/**
 * One block of the conversation, drawn as web draws it in a pane: a line of who said
 * it, the language it was spoken in (when the server identified it) and its time in
 * the recording; then the words as spoken, with what the recogniser heard a tap away
 * when they were repaired; then the translation; and a note when it was never read
 * aloud — on the source pane too, so its reader is told.
 *
 * A block spoken in the language it would be translated into is said once.
 */

import { memo, useState } from 'react';
import { Platform, Pressable, View, type TextStyle } from 'react-native';
import { VolumeX } from 'lucide-react-native';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { useT } from '@/i18n/locale-provider';
import { formatElapsed } from '@/translate/elapsed-time';
import type { ReadingFont } from '@/translate/reading-appearance';
import type { ReadingStyle } from '@/translate/reading-style';
import { languageNameKey } from '@/translate/status-text';
import type { TranscriptBlock, TranscriptSide } from '@/translate/transcript-blocks';
import { SpeakerChip } from './speaker-chip';

/**
 * The reader's font as this platform names it. `sans` is the app's own face (the
 * class already sets it); `legible` is the system face, drawn for legibility first.
 */
export function fontFamilyOf(font: ReadingFont): TextStyle['fontFamily'] {
  if (font === 'serif') return Platform.OS === 'ios' ? 'Georgia' : 'serif';
  if (font === 'mono') return Platform.OS === 'ios' ? 'Menlo' : 'monospace';
  if (font === 'legible') return Platform.OS === 'ios' ? 'System' : 'sans-serif';
  return undefined;
}

interface TranscriptBlockViewProps {
  block: TranscriptBlock;
  side: TranscriptSide;
  reading: ReadingStyle;
  font: ReadingFont;
  speakerLabels: boolean;
  /** Opens the speaker sheet for this block; absent where the pane does not attribute. */
  onSpeaker?: (block: TranscriptBlock) => void;
}

/**
 * Memoised: when the screen re-renders without the transcript changing (status, a
 * sheet opening), the rows keep their props and skip the redraw. A transcript change
 * rebuilds every block object, so then every visible row redraws.
 */
export const TranscriptBlockView = memo(function TranscriptBlockView({
  block,
  side,
  reading,
  font,
  speakerLabels,
  onSpeaker,
}: TranscriptBlockViewProps) {
  const t = useT();
  const [showRaw, setShowRaw] = useState(false);
  const fontFamily = fontFamilyOf(font);
  const align = { textAlign: reading.textAlign } as const;
  const showsSource = side !== 'target';
  const showsTarget = side !== 'source';
  const languages = block.languages.map((code) => t(languageNameKey(code))).join(' · ');
  const hasMeta = speakerLabels || block.atMs !== null || block.tagged;

  return (
    <View className="gap-2 py-4">
      {hasMeta ? (
        <View className="flex-row flex-wrap items-center gap-x-3 gap-y-1">
          {speakerLabels ? (
            <SpeakerChip
              speaker={block.speaker}
              origin={block.origin}
              color={reading.speakerColor}
              {...(onSpeaker ? { onPress: () => onSpeaker(block) } : {})}
            />
          ) : null}
          {block.tagged ? (
            <Text
              className="text-sm text-muted-foreground"
              accessibilityLabel={t('web.translate.turnLanguage', { language: languages })}
            >
              {languages}
            </Text>
          ) : null}
          {block.atMs === null ? null : (
            <Text
              className="text-sm text-muted-foreground"
              style={[
                { fontVariant: ['tabular-nums'] },
                reading.timeColor ? { color: reading.timeColor } : null,
              ]}
            >
              {formatElapsed(Math.floor(block.atMs / 1000))}
            </Text>
          )}
        </View>
      ) : null}

      {showsSource ? (
        <View className="gap-1">
          <Text className="text-prose" style={[reading.source, align, { fontFamily }]}>
            {block.sourceText}
          </Text>
          {block.repaired ? (
            <>
              <Pressable
                onPress={() => setShowRaw((open) => !open)}
                accessibilityRole="button"
                accessibilityState={{ expanded: showRaw }}
                hitSlop={12}
                className="self-start"
              >
                <Text className="text-sm font-medium text-muted-foreground underline">
                  {t('web.translate.sourceRawToggle')}
                </Text>
              </Pressable>
              {showRaw ? (
                <Text className="text-sm text-muted-foreground">
                  {`${t('web.translate.sourceRawLabel')} ${block.rawSourceText}`}
                </Text>
              ) : null}
            </>
          ) : null}
        </View>
      ) : null}

      {showsTarget && !(block.inTarget && showsSource) ? (
        <Text className="text-foreground" style={[reading.target, align, { fontFamily }]}>
          {block.targetText}
        </Text>
      ) : null}

      {block.unheard ? (
        <View className="flex-row items-center gap-1">
          <Icon as={VolumeX} size={14} className="text-muted-foreground" />
          <Text className="text-sm text-muted-foreground">{t('web.translate.turnUnheard')}</Text>
        </View>
      ) : null}
    </View>
  );
});
