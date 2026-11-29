/**
 * History: saved conversations, newest first, under the day each started.
 *
 * A search field sits above the list; it matches without diacritics, as web's does,
 * because the API normalises both sides. A row opens the conversation; a long press
 * opens its actions (rename, share, delete). Pull to refresh; the next page loads as
 * the end comes into view, and a failed page offers to load it again in place.
 */

import { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  SectionList,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Search, X } from 'lucide-react-native';
import { listConversations } from '@/clients/api-client';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { groupByDay } from '@/history/day-groups';
import { describeConversation } from '@/history/describe-conversation';
import { searchTerm, titleOf } from '@/history/history-format';
import { useDebouncedValue } from '@/history/use-debounced-value';
import { useLocale, useT } from '@/i18n/locale-provider';
import { useFieldRecess } from '@/ui/elevation';
import { GhostButton } from '@/ui/components/ghost-button';
import { InlineNotice } from '@/ui/components/inline-notice';
import { ListRow } from '@/ui/components/list-row';
import { useConversationActions } from './conversation-actions';

const PAGE_SIZE = 20;
const FILL = { flex: 1 } as const;

export function HistoryList({ header }: { header: React.ReactElement }) {
  const t = useT();
  const { locale } = useLocale();
  const router = useRouter();
  const recess = useFieldRecess();
  const actions = useConversationActions();
  const [raw, setRaw] = useState('');
  // A request when the reader pauses, not one per key.
  const term = searchTerm(useDebouncedValue(raw, 350));

  const query = useInfiniteQuery({
    // 'list' keeps a search for the word "recent" off Home's ['conversations', 'recent'].
    queryKey: ['conversations', 'list', term],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      listConversations({ limit: PAGE_SIZE, ...(pageParam ? { cursor: pageParam } : {}), q: term }),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });

  const conversations = query.data?.pages.flatMap((page) => page.conversations) ?? [];
  const sections = groupByDay(conversations, locale).map((group) => ({
    key: group.key,
    title: group.label,
    data: group.items,
  }));

  const search = (
    <View
      style={recess}
      className="min-h-12 flex-row items-center gap-2 rounded-md border border-border bg-card px-4"
    >
      <Icon as={Search} size={18} className="text-muted-foreground" />
      <TextInput
        value={raw}
        onChangeText={setRaw}
        placeholder={t('web.history.searchPlaceholder')}
        accessibilityLabel={t('web.history.searchLabel')}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        className="flex-1 py-2 font-sans text-md text-foreground placeholder:text-muted-foreground"
      />
      {raw ? (
        <Pressable
          onPress={() => setRaw('')}
          accessibilityRole="button"
          accessibilityLabel={t('web.history.clearSearch')}
          className="h-10 w-10 items-center justify-center rounded-full active:bg-muted"
        >
          <Icon as={X} size={18} className="text-muted-foreground" />
        </Pressable>
      ) : null}
    </View>
  );

  return (
    <View className="flex-1 bg-background">
      <SafeAreaView edges={['top', 'left', 'right']} style={FILL}>
        <SectionList
          sections={sections}
          keyExtractor={(item) => item.conversationId}
          stickySectionHeadersEnabled={false}
          keyboardShouldPersistTaps="handled"
          contentContainerClassName="grow gap-0 px-4 pb-8"
          ListHeaderComponent={
            <View className="gap-4 pb-2 pt-2">
              {header}
              {search}
            </View>
          }
          refreshControl={
            <RefreshControl
              refreshing={query.isRefetching && !query.isFetchingNextPage}
              onRefresh={() => void query.refetch()}
            />
          }
          onEndReached={() => {
            if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
          }}
          onEndReachedThreshold={0.5}
          renderSectionHeader={({ section }) => (
            <Text className="pb-1 pt-6 text-xs font-semibold uppercase text-muted-foreground">
              {section.title}
            </Text>
          )}
          renderItem={({ item }) => (
            <ListRow
              title={titleOf(item) ?? t('web.history.untitled')}
              subtitle={describeConversation(t, item)}
              onPress={() =>
                router.push({
                  pathname: '/history/[conversationId]',
                  params: { conversationId: item.conversationId },
                })
              }
              onLongPress={() => actions.openFor(item)}
            />
          )}
          ListEmptyComponent={
            query.isPending ? (
              <ActivityIndicator className="mt-8 text-muted-foreground" />
            ) : query.isError ? (
              <View className="gap-4 pt-6">
                <InlineNotice tone="error" message={t('web.history.loadFailed')} />
                <GhostButton label={t('web.history.retry')} onPress={() => void query.refetch()} />
              </View>
            ) : (
              <View className="items-center gap-2 px-6 pt-12">
                <Text className="text-center text-md font-semibold">
                  {term ? t('web.history.searchNoResults') : t('web.history.empty')}
                </Text>
                {term ? (
                  <GhostButton
                    variant="link"
                    label={t('web.history.clearSearch')}
                    onPress={() => setRaw('')}
                  />
                ) : (
                  <Text className="text-center text-base text-prose">
                    {t('web.history.emptyBody')}
                  </Text>
                )}
              </View>
            )
          }
          ListFooterComponent={
            query.isFetchingNextPage ? (
              <ActivityIndicator className="mt-4 text-muted-foreground" />
            ) : query.isFetchNextPageError ? (
              // The rows already loaded stay exactly where they are.
              <View className="pt-4">
                <GhostButton
                  label={t('web.history.loadMore')}
                  onPress={() => void query.fetchNextPage()}
                />
              </View>
            ) : undefined
          }
        />
      </SafeAreaView>
      {actions.sheets}
    </View>
  );
}
