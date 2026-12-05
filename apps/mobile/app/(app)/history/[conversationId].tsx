/**
 * One saved conversation, as web's History pane: its name in the bar, its facts and
 * recording controls, then its transcript and its minutes under a segmented control
 * (web's two tabs). The bar's `⋯` opens the same actions as the row's `⋯` in
 * History — rename, copy, download, share, delete.
 *
 * The transcript reads as web reads it back: who spoke, what they said, then the
 * translation in the larger weight, each turn behind a left rule; with a recording,
 * a turn's time plays from that moment. Minutes are written in the interface
 * language, generated on demand and kept by the API; Generate is the screen's one
 * accent.
 */

import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, ScrollView, View } from 'react-native';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ellipsis } from 'lucide-react-native';
import type { LanguageCode } from '@chatofy/types';
import { generateConversationMinutes } from '@/clients/api-client';
import { useConversationActions } from '@/components/library/conversation-actions';
import {
  ConversationDetailLoading,
  ConversationDetailMissing,
  ConversationFacts,
  TranscriptTurn,
} from '@/components/library/conversation-detail-parts';
import { RecordingControls } from '@/components/library/recording-controls';
import { MinutesPanel } from '@/components/minutes/minutes-panel';
import { HeaderAction } from '@/components/ui/header-action';
import { Text } from '@/components/ui/text';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { activeDurationMs } from '@/history/conversation-formatting';
import {
  conversationKey,
  conversationMinutesKey,
  fetchConversation,
  fetchMinutesOrNull,
} from '@/history/conversation-queries';
import { titleOf } from '@/history/history-format';
import { leaveLibraryNotice } from '@/history/library-notice';
import { useRecordingPlayer } from '@/history/use-recording-player';
import { useLocale, useT } from '@/i18n/locale-provider';
import { selectionTick } from '@/native/optional-native';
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
  const [notice, setNotice] = useState<string | null>(null);
  const enabled = typeof conversationId === 'string' && conversationId.length > 0;
  const player = useRecordingPlayer(conversationId);

  const query = useQuery({
    queryKey: conversationKey(conversationId),
    queryFn: () => fetchConversation(conversationId),
    enabled,
  });

  const minutes = useQuery({
    queryKey: conversationMinutesKey(conversationId),
    queryFn: () => fetchMinutesOrNull(conversationId),
    enabled,
  });

  const generate = useMutation({
    mutationFn: () => generateConversationMinutes(conversationId, locale as LanguageCode),
    onSuccess: (result) => {
      queryClient.setQueryData(conversationMinutesKey(conversationId), result.minutes);
      void queryClient.invalidateQueries({ queryKey: ['conversations'] });
    },
  });

  const conversation = query.data?.conversation;
  const actions = useConversationActions({
    loaded: conversation,
    // `undefined` while the minutes are loading or failed, so a `.md` reads them
    // itself instead of being written without them as if none existed.
    minutes: minutes.isSuccess ? minutes.data : undefined,
    onRenamed: setNotice,
    onDeleted: () => {
      leaveLibraryNotice('history', t('web.history.deleted'));
      router.back();
    },
  });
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

  if (query.isPending) return <ConversationDetailLoading />;

  if (query.isError || !conversation) {
    return <ConversationDetailMissing onRetry={() => void query.refetch()} />;
  }

  const hasMinutes = minutes.data?.status === 'ready';
  // The scrubber's span from the STORED duration: a recorder-made WebM carries none.
  const totalMs = conversation.audioDurationMs ?? activeDurationMs(conversation);

  const header = (
    <View className="gap-4">
      {notice ? <InlineNotice message={notice} /> : null}
      <ConversationFacts conversation={conversation} />
      {conversation.hasRecording ? <RecordingControls player={player} totalMs={totalMs} /> : null}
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
    </View>
  );

  return (
    <View className="flex-1 bg-background">
      {pane === 'transcript' ? (
        <FlatList
          contentInsetAdjustmentBehavior="automatic"
          data={conversation.turns}
          keyExtractor={(turn) => String(turn.position)}
          contentContainerClassName="gap-4 px-4 pb-8 pt-2"
          ListHeaderComponent={header}
          ListEmptyComponent={
            <Text className="text-base text-prose">{t('common.minutes.nothingSaid')}</Text>
          }
          renderItem={({ item }) => (
            <TranscriptTurn
              turn={item}
              languages={conversation.languages}
              audioOffsetMs={conversation.audioOffsetMs}
              // Only when there is something to seek and play; otherwise plain text.
              onSeek={conversation.hasRecording && !player.unplayable ? player.seekTo : undefined}
            />
          )}
        />
      ) : (
        <ScrollView
          contentInsetAdjustmentBehavior="automatic"
          contentContainerClassName="gap-6 px-4 pb-8 pt-2"
        >
          {header}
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
              canGenerate={conversation.turns.length > 0}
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
