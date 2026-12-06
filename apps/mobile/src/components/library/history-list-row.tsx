/**
 * One conversation in History, as web's row: the title and the time it started, the
 * first line said (when a title stands above it), then what kind of conversation it
 * was — and a Minutes mark when minutes exist. The title is set in medium only when
 * it is a written title; a preview standing in for one stays regular, so a guess at
 * the topic reads differently from a name.
 *
 * The `⋯` beside it opens the conversation's actions, as web's row `⋯` does on a
 * touch screen; a long press on the row opens the same sheet. The row does not lift
 * when pressed — it darkens to `muted`, as a list row does.
 */

import { Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ellipsis } from 'lucide-react-native';
import type { ConversationSummary } from '@chatofy/types';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { formatTime } from '@/history/conversation-formatting';
import { describeConversation, spokenConversation } from '@/history/describe-conversation';
import { useLocale, useT } from '@/i18n/locale-provider';
import { cn } from '@/lib/utils';

interface HistoryListRowProps {
  conversation: ConversationSummary;
  onActions: (conversation: ConversationSummary) => void;
}

export function HistoryListRow({ conversation, onActions }: HistoryListRowProps) {
  const t = useT();
  const { locale } = useLocale();
  const router = useRouter();
  const name = conversation.title ?? (conversation.preview || t('web.history.untitled'));
  const time = formatTime(conversation.startedAt, locale);
  const preview = conversation.title && conversation.preview ? conversation.preview : null;

  return (
    <View className="flex-row items-start border-b border-border">
      <Pressable
        onPress={() =>
          router.push({
            pathname: '/history/[conversationId]',
            params: { conversationId: conversation.conversationId },
          })
        }
        onLongPress={() => onActions(conversation)}
        accessibilityRole="button"
        accessibilityLabel={[
          name,
          time,
          preview,
          spokenConversation(t, conversation),
          conversation.hasMinutes ? t('web.history.minutesReady') : null,
        ]
          .filter(Boolean)
          .join(', ')}
        className="min-h-14 flex-1 gap-1 py-2 pr-2 active:bg-muted"
      >
        <View className="flex-row items-baseline gap-4">
          <Text
            numberOfLines={1}
            className={cn('flex-1 text-base', conversation.title ? 'font-medium' : 'font-normal')}
          >
            {name}
          </Text>
          <Text className="text-sm tabular-nums text-muted-foreground">{time}</Text>
        </View>
        {preview ? (
          <Text numberOfLines={1} className="text-sm text-muted-foreground">
            {preview}
          </Text>
        ) : null}
        <View className="flex-row items-center gap-2">
          <Text numberOfLines={1} className="flex-1 text-sm text-muted-foreground">
            {describeConversation(t, conversation)}
          </Text>
          {/* Only when minutes exist; never truncated away — the line beside it
              gives up its tail first. */}
          {conversation.hasMinutes ? (
            <View className="rounded-full bg-secondary px-2 py-1">
              <Text className="text-xs font-medium">{t('web.history.minutesReady')}</Text>
            </View>
          ) : null}
        </View>
      </Pressable>
      <Pressable
        onPress={() => onActions(conversation)}
        accessibilityRole="button"
        accessibilityLabel={t('web.history.rowActions', { title: name })}
        className="h-12 w-12 items-center justify-center rounded-full active:bg-muted"
      >
        <Icon as={Ellipsis} size={18} className="text-muted-foreground" />
      </Pressable>
    </View>
  );
}
