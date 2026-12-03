/**
 * The conversation as it is read: one block per turn, newest at the bottom, following
 * the end of the list until the reader drags away from it.
 *
 * The translation is the largest thing on the screen (`md`, weight 500) — it is what
 * the listener reads — with the words as spoken under it in `prose`. A line still
 * being spoken or translated is drawn in `prose` until it settles. Each turn names the
 * language it was spoken in, in the interface language: a code such as "VI" is never
 * shown to a reader (design guidelines, "Copy register").
 *
 * Before the first turn, the lotus stands above the first step, as on web's empty
 * source pane: above the sentence, never behind it.
 */

import { useRef } from 'react';
import { FlatList, View } from 'react-native';
import { BrandMark } from '@/components/brand/brand-mark';
import { Text } from '@/components/ui/text';
import { useT } from '@/i18n/locale-provider';
import { cn } from '@/lib/utils';
import { languageNameKey } from '@/translate/status-text';
import { READING_CLASSES, type ReadingSize } from '@/translate/reading-size';
import { useSmoothTextReveal } from '@/translate/use-smooth-text-reveal';
import type { TurnRow } from '@/translate/turn-display';

const AT_END_SLOP = 48;

interface TurnListProps {
  rows: TurnRow[];
  emptyText: string;
  /** The reader's chosen size; the translation stays the larger line at every step. */
  size?: ReadingSize;
}

export function TurnList({ rows, emptyText, size = 'regular' }: TurnListProps) {
  const t = useT();
  const reading = READING_CLASSES[size];
  const listRef = useRef<FlatList<TurnRow>>(null);
  // Only a drag unpins: the list's own scroll to the end lags new content, and must not.
  const pinnedRef = useRef(true);

  return (
    <FlatList
      ref={listRef}
      data={rows}
      keyExtractor={(row) => row.key}
      onContentSizeChange={() => {
        // An emptied list is a new conversation, whatever was read back in the last one.
        if (rows.length === 0) pinnedRef.current = true;
        if (pinnedRef.current) listRef.current?.scrollToEnd({ animated: true });
      }}
      onScrollBeginDrag={() => {
        pinnedRef.current = false;
      }}
      onScroll={({ nativeEvent: { contentOffset, contentSize, layoutMeasurement } }) => {
        const bottom = contentOffset.y + layoutMeasurement.height;
        if (bottom >= contentSize.height - AT_END_SLOP) pinnedRef.current = true;
      }}
      scrollEventThrottle={100}
      contentContainerClassName={rows.length === 0 ? 'grow justify-center' : 'pb-4'}
      ListEmptyComponent={
        <View className="items-center gap-4 px-6">
          <BrandMark size={56} />
          {/* At the chosen size, so Text size shows its effect before anything is said. */}
          <Text className={cn('text-center text-prose', reading.source)}>{emptyText}</Text>
        </View>
      }
      renderItem={({ item }) => {
        const language = item.sourceLanguage ? t(languageNameKey(item.sourceLanguage)) : null;
        return (
          <View className="gap-2 border-b border-border py-4">
            {language ? (
              <View className="self-start rounded-full bg-muted px-2 py-1">
                <Text
                  className="text-xs font-medium text-muted-foreground"
                  accessibilityLabel={t('web.translate.turnLanguage', { language })}
                >
                  {language}
                </Text>
              </View>
            ) : null}
            {item.live ? (
              <LiveTexts
                translation={item.translation}
                source={item.sourceText}
                reading={reading}
              />
            ) : (
              <Texts translation={item.translation} source={item.sourceText} reading={reading} />
            )}
            {item.unheard ? (
              <Text className="text-sm italic text-muted-foreground">
                {t('mobile.translate.unheard')}
              </Text>
            ) : null}
          </View>
        );
      }}
    />
  );
}

type Reading = (typeof READING_CLASSES)[ReadingSize];

/** A turn's two lines: the translation larger, the words as spoken under it. */
function Texts({
  translation,
  source,
  reading,
  live = false,
}: {
  translation: string;
  source: string;
  reading: Reading;
  live?: boolean;
}) {
  return (
    <>
      {translation ? (
        <Text
          className={cn(
            'font-medium',
            reading.translation,
            live ? 'text-prose' : 'text-foreground',
          )}
        >
          {translation}
        </Text>
      ) : null}
      <Text className={cn('text-prose', reading.source)}>{source}</Text>
    </>
  );
}

/**
 * The turn being spoken, typed in as it arrives, with web's pacing: the words as
 * spoken at the recogniser's rhythm, the translation holding its last guess while a
 * new, shorter one streams in.
 */
function LiveTexts({
  translation,
  source,
  reading,
}: {
  translation: string;
  source: string;
  reading: Reading;
}) {
  const shownSource = useSmoothTextReveal(source, { initialIntervalMs: 300 });
  const shownTranslation = useSmoothTextReveal(translation, {
    initialIntervalMs: 120,
    holdWhileShorter: true,
    maxGraphemesPerFrame: 4,
  });
  return <Texts translation={shownTranslation} source={shownSource} reading={reading} live />;
}
