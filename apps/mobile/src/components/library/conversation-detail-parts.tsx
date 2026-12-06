/**
 * The pieces of a stored conversation's page, as web draws them: its facts line,
 * one transcript turn, and the loading and not-found states.
 */

import { Pressable, View } from 'react-native';
import { AudioLines, FileX2 } from 'lucide-react-native';
import {
  primaryTranslation,
  type Conversation,
  type ConversationTurn,
  type LanguageCode,
} from '@chatofy/types';
import { Icon } from '@/components/ui/icon';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import {
  durationMinutes,
  formatConversationDate,
  formatTimeRange,
  kindWord,
  languagePairSpoken,
  languagePairText,
  speakerName,
  speakersLabel,
  turnCountLabel,
} from '@/history/conversation-formatting';
import { formatOffset, mediaOffset } from '@/history/transcript-time';
import { useLocale, useT } from '@/i18n/locale-provider';
import { GhostButton } from '@/ui/components/ghost-button';

/**
 * Everything the conversation is besides what it was about: the date, the kind and
 * its languages (in ink), the time range, the length, the turns, who spoke, and
 * whether there is a recording. One wrapping line, as on web.
 */
export function ConversationFacts({ conversation }: { conversation: Conversation }) {
  const t = useT();
  const { locale } = useLocale();
  const kind = `${kindWord(conversation, t)} · ${languagePairText(conversation, t)}`;
  const rest = [
    formatTimeRange(conversation, locale, t),
    t('web.history.duration', { minutes: durationMinutes(conversation) }),
    turnCountLabel(t, conversation.turnCount),
    conversation.speakerCount > 0 ? speakersLabel(t, conversation) : null,
  ].filter((part): part is string => part !== null);
  const spoken = [
    formatConversationDate(conversation, locale),
    `${kindWord(conversation, t)}, ${languagePairSpoken(conversation, t)}`,
    ...rest,
    conversation.hasRecording ? t('web.history.recording') : null,
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <Text accessibilityLabel={spoken} className="text-sm leading-5 text-muted-foreground">
      {formatConversationDate(conversation, locale)}
      {' · '}
      <Text className="text-sm font-medium text-foreground">{kind}</Text>
      {rest.map((part) => ` · ${part}`).join('')}
      {conversation.hasRecording ? ' · ' : null}
      {conversation.hasRecording ? (
        <Text className="text-sm text-muted-foreground">
          <Icon as={AudioLines} size={14} className="text-muted-foreground" />{' '}
          {t('web.history.recording')}
        </Text>
      ) : null}
    </Text>
  );
}

interface TranscriptTurnProps {
  turn: ConversationTurn;
  languages: readonly LanguageCode[];
  audioOffsetMs: number | null;
  /** Jump the recording here and play; absent without a recording, so the time is text. */
  onSeek?: (ms: number) => void;
}

/**
 * One turn, read back as it was on screen: who spoke, what they said, and the
 * translation under it in the larger weight — the order web reads it in — behind a
 * left rule. Its time sits at the top right, and plays from there when there is a
 * recording to play.
 */
export function TranscriptTurn({ turn, languages, audioOffsetMs, onSeek }: TranscriptTurnProps) {
  const t = useT();
  const at = mediaOffset(turn.offsetMs, audioOffsetMs);
  const translation = primaryTranslation(turn, languages);

  return (
    <View className="gap-1 border-l-2 border-primary pl-4">
      <View className="flex-row items-start gap-2">
        <Text className="flex-1 text-sm font-semibold text-muted-foreground">
          {speakerName(turn, t)}
        </Text>
        {at === null ? null : onSeek ? (
          <Pressable
            onPress={() => onSeek(at)}
            accessibilityRole="button"
            accessibilityLabel={t('web.history.playFrom', { time: formatOffset(at) })}
            hitSlop={12}
            className="rounded-sm px-1 active:bg-muted"
          >
            <Text className="text-xs tabular-nums text-muted-foreground">{formatOffset(at)}</Text>
          </Pressable>
        ) : (
          <Text className="text-xs tabular-nums text-muted-foreground">{formatOffset(at)}</Text>
        )}
      </View>
      <Text className="text-base leading-6 text-prose">{turn.displayText ?? turn.sourceText}</Text>
      {translation ? <Text className="text-md font-medium leading-6">{translation}</Text> : null}
    </View>
  );
}

/** The first load, in the shape it becomes: facts, the pane switch, transcript turns. */
export function ConversationDetailLoading() {
  const t = useT();
  return (
    <View
      accessible
      accessibilityLabel={t('web.history.loading')}
      accessibilityLiveRegion="polite"
      className="flex-1 gap-6 bg-background px-4 pt-4"
    >
      <Skeleton className="h-3 w-full" />
      <Skeleton className="h-12 w-full" />
      {[0, 1, 2].map((turn) => (
        <View key={turn} className="gap-2 border-l-2 border-border pl-4">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-48" />
        </View>
      ))}
    </View>
  );
}

/**
 * A foreign or deleted id, said as one message whatever the cause, as web does. The
 * phone keeps a Try again under it: a dropped connection is the likelier cause here.
 */
export function ConversationDetailMissing({ onRetry }: { onRetry: () => void }) {
  const t = useT();
  return (
    <View className="flex-1 items-center gap-4 bg-background px-6 pt-12">
      <Icon as={FileX2} size={64} strokeWidth={1.25} className="text-border-strong" />
      <Text className="text-center text-base font-semibold">{t('web.history.notFound')}</Text>
      <Text className="text-center text-base text-prose">{t('web.history.notFoundBody')}</Text>
      <GhostButton label={t('web.history.retry')} onPress={onRetry} />
    </View>
  );
}
