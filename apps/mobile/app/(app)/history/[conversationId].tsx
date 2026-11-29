/**
 * One saved conversation: its transcript and its minutes, a segmented control between
 * them as web's History pane has two tabs. The header's menu opens the same actions as
 * a long press on the row — rename, share the transcript, delete.
 *
 * The transcript reads like the live screen: the translation is the larger line, the
 * words as spoken under it, each turn naming its language in words. Minutes are
 * written in the interface language, generated on demand and kept by the API.
 */

import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, ScrollView, View } from 'react-native';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ellipsis } from 'lucide-react-native';
import { ApiClientError } from '@chatofy/api-client';
import type { LanguageCode } from '@chatofy/types';
import {
  generateConversationMinutes,
  getConversation,
  getConversationMinutes,
} from '@/clients/api-client';
import { useConversationActions } from '@/components/library/conversation-actions';
import { MinutesPanel } from '@/components/minutes/minutes-panel';
import { HeaderAction } from '@/components/ui/header-action';
import { Text } from '@/components/ui/text';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { detailTurns, titleOf } from '@/history/history-format';
import { useLocale, useT } from '@/i18n/locale-provider';
import { selectionTick } from '@/native/optional-native';
import { languageNameKey } from '@/translate/status-text';
import { GhostButton } from '@/ui/components/ghost-button';
import { InlineNotice } from '@/ui/components/inline-notice';

type Pane = 'transcript' | 'minutes';

export default function ConversationDetailScreen() {
  const t = useT();
  const { locale } = useLocale();
  const router = useRouter();
  const navigation = useNavigation();
  const queryClient = useQueryClient();
  const { conversationId } = useLocalSearchParams<{ conversationId: string }>();
  const [pane, setPane] = useState<Pane>('transcript');
  const actions = useConversationActions(() => router.back());
  const enabled = typeof conversationId === 'string' && conversationId.length > 0;

  const query = useQuery({
    queryKey: ['conversation', conversationId],
    queryFn: () => getConversation(conversationId),
    enabled,
  });

  const minutesKey = ['conversation', conversationId, 'minutes'];
  const minutes = useQuery({
    queryKey: minutesKey,
    // None generated yet is an answer, not a failure.
    queryFn: async () => {
      try {
        return (await getConversationMinutes(conversationId)).minutes;
      } catch (err) {
        if (err instanceof ApiClientError && err.status === 404) return null;
        throw err;
      }
    },
    enabled,
  });

  const generate = useMutation({
    mutationFn: () => generateConversationMinutes(conversationId, locale as LanguageCode),
    onSuccess: (result) => {
      queryClient.setQueryData(minutesKey, result.minutes);
      void queryClient.invalidateQueries({ queryKey: ['conversations'] });
    },
  });

  const conversation = query.data?.conversation;
  const title = conversation ? (titleOf(conversation) ?? t('web.history.untitled')) : '';

  useEffect(() => {
    navigation.setOptions({
      title,
      headerRight: conversation
        ? () => (
            <HeaderAction
              icon={Ellipsis}
              label={t('web.history.moreActions')}
              onPress={() => actions.openFor(conversation)}
            />
          )
        : undefined,
    });
    // `actions` is rebuilt each render; its `openFor` only reads state set on call.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigation, title, conversation, t]);

  if (query.isPending) {
    return (
      <View className="flex-1 items-center justify-center bg-background">
        <ActivityIndicator className="text-muted-foreground" />
      </View>
    );
  }

  if (query.isError || !conversation) {
    return (
      <View className="flex-1 justify-center gap-4 bg-background p-4">
        <InlineNotice tone="error" message={t('web.history.notFound')} />
        <Text className="text-base text-prose">{t('web.history.notFoundBody')}</Text>
        <GhostButton label={t('web.history.retry')} onPress={() => void query.refetch()} />
      </View>
    );
  }

  const turns = detailTurns(conversation.turns);
  const hasMinutes = minutes.data?.status === 'ready';

  const switcher = (
    <ToggleGroup
      type="single"
      value={pane}
      accessibilityLabel={title}
      onValueChange={(value) => {
        if ((value === 'transcript' || value === 'minutes') && value !== pane) {
          selectionTick();
          setPane(value);
        }
      }}
    >
      <ToggleGroupItem value="transcript" accessibilityLabel={t('common.transcript')}>
        <Text>{t('common.transcript')}</Text>
      </ToggleGroupItem>
      <ToggleGroupItem
        value="minutes"
        accessibilityLabel={
          hasMinutes
            ? `${t('web.history.tabMinutes')} ${t('web.history.tabMinutesReady')}`
            : t('web.history.tabMinutes')
        }
      >
        <Text>{t('web.history.tabMinutes')}</Text>
        {hasMinutes ? <View className="h-2 w-2 rounded-full bg-foreground" /> : null}
      </ToggleGroupItem>
    </ToggleGroup>
  );

  return (
    <View className="flex-1 bg-background">
      {pane === 'transcript' ? (
        <FlatList
          contentInsetAdjustmentBehavior="automatic"
          data={turns}
          keyExtractor={(turn) => String(turn.position)}
          contentContainerClassName="gap-6 px-4 pb-8 pt-2"
          ListHeaderComponent={switcher}
          ListEmptyComponent={
            <Text className="text-base text-prose">{t('common.minutes.nothingSaid')}</Text>
          }
          renderItem={({ item }) => (
            <View className="gap-1">
              {item.sourceLanguage || item.speakerLabel ? (
                <Text className="text-xs font-semibold uppercase text-muted-foreground">
                  {[
                    item.speakerLabel,
                    item.sourceLanguage ? t(languageNameKey(item.sourceLanguage)) : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              ) : null}
              {item.translation ? (
                <Text className="text-md font-medium leading-6">{item.translation}</Text>
              ) : null}
              <Text className="text-base leading-6 text-prose">{item.sourceText}</Text>
            </View>
          )}
        />
      ) : (
        <ScrollView
          contentInsetAdjustmentBehavior="automatic"
          contentContainerClassName="gap-6 px-4 pb-8 pt-2"
        >
          {switcher}
          {minutes.isPending ? (
            <ActivityIndicator className="text-muted-foreground" />
          ) : minutes.isError ? (
            <View className="gap-4">
              <InlineNotice tone="error" message={t('common.minutes.failed')} />
              <GhostButton label={t('web.history.retry')} onPress={() => void minutes.refetch()} />
            </View>
          ) : (
            <MinutesPanel
              minutes={minutes.data}
              generating={generate.isPending}
              failed={generate.isError || minutes.data?.status === 'failed'}
              canGenerate={turns.length > 0}
              onGenerate={() => generate.mutate()}
              emptyText={t('web.translate.minutesEmpty')}
              generatingText={t('web.translate.minutesGenerating')}
              title={title}
            />
          )}
        </ScrollView>
      )}
      {actions.sheets}
    </View>
  );
}
