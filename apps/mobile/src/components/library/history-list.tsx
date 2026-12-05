/**
 * History: saved conversations, newest first, under the day each started — web's
 * list, in the Library tab.
 *
 * A search field sits above the list; it matches without diacritics, as web's does,
 * because the API normalises both sides, and it is off for an account with nothing
 * stored, where a search could only ever answer "nothing". A row opens the
 * conversation; its `⋯` (or a long press) opens its actions. Load more is a visible
 * button under the list, as on web, with its failure said beside it and the rows
 * already loaded kept. Pull to refresh is the phone's own.
 *
 * History never follows the workspace: conversations are always the reader's own,
 * so this shelf draws no workspace pill.
 */

import { useEffect, useState } from 'react';
import { Pressable, RefreshControl, SectionList, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Search, X } from 'lucide-react-native';
import { SEARCH_LIMITS } from '@chatofy/types';
import { listConversations } from '@/clients/api-client';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { clearExports } from '@/history/conversation-files';
import { groupByDay } from '@/history/day-groups';
import { searchTerm } from '@/history/history-format';
import { useLibraryNotice } from '@/history/library-notice';
import { useDebouncedValue } from '@/history/use-debounced-value';
import { useLocale, useT } from '@/i18n/locale-provider';
import { cn } from '@/lib/utils';
import { useFieldRecess } from '@/ui/elevation';
import { GhostButton } from '@/ui/components/ghost-button';
import { InlineNotice } from '@/ui/components/inline-notice';
import { useConversationActions } from './conversation-actions';
import { HistoryListRow } from './history-list-row';
import { HistoryListEmpty, HistoryListLoading, HistoryListNoMatch } from './history-list-states';

const PAGE_SIZE = 20;
const FILL = { flex: 1 } as const;

export function HistoryList({ header }: { header: React.ReactElement }) {
  const t = useT();
  const { locale } = useLocale();
  const recess = useFieldRecess();
  const [notice, setNotice] = useLibraryNotice('history');
  // Exports shared in an earlier visit (or left by a killed app) have been read by now.
  useEffect(() => clearExports(), []);
  const actions = useConversationActions({
    onRenamed: setNotice,
    onDeleted: () => setNotice(t('web.history.deleted')),
  });
  const [raw, setRaw] = useState('');
  // A request when the reader pauses, not one per key.
  const debounced = useDebouncedValue(raw, 350);
  const term = searchTerm(debounced);

  const query = useInfiniteQuery({
    // 'list' keeps a search for the word "recent" off Home's ['conversations', 'recent'].
    queryKey: ['conversations', 'list', term],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      listConversations({ limit: PAGE_SIZE, ...(pageParam ? { cursor: pageParam } : {}), q: term }),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });

  const conversations = query.data?.pages.flatMap((page) => page.conversations) ?? [];
  const sections = groupByDay(conversations, locale, {
    today: t('web.billing.usageToday'),
    yesterday: t('web.billing.usageYesterday'),
  }).map((group) => ({
    key: group.key,
    title: group.label,
    data: group.items,
  }));
  // Read off the debounced text, not the typed one: backspacing a search away would
  // otherwise turn the field off mid-gesture over the empty result being cleared.
  const nothingToSearch = debounced.trim() === '' && query.isSuccess && conversations.length === 0;

  const search = (
    <View
      style={nothingToSearch ? undefined : recess}
      className={cn(
        'min-h-12 flex-row items-center gap-2 rounded-md border border-border px-4',
        nothingToSearch ? 'bg-muted' : 'bg-card',
      )}
    >
      <Icon as={Search} size={18} className="text-muted-foreground" />
      <TextInput
        value={raw}
        onChangeText={setRaw}
        editable={!nothingToSearch}
        maxLength={SEARCH_LIMITS.MAX_CHARS}
        placeholder={t('web.history.searchPlaceholder')}
        accessibilityLabel={t('web.history.searchLabel')}
        accessibilityState={{ disabled: nothingToSearch }}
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
              {notice ? <InlineNotice message={notice} /> : null}
            </View>
          }
          refreshControl={
            <RefreshControl
              refreshing={query.isRefetching && !query.isFetchingNextPage}
              onRefresh={() => void query.refetch()}
            />
          }
          renderSectionHeader={({ section }) => (
            <Text className="pb-1 pt-6 text-xs font-semibold uppercase text-muted-foreground">
              {section.title}
            </Text>
          )}
          renderItem={({ item }) => (
            <HistoryListRow conversation={item} onActions={actions.openFor} />
          )}
          ListEmptyComponent={
            query.isPending ? (
              <HistoryListLoading />
            ) : query.isError ? (
              <View className="gap-4 pt-6">
                <InlineNotice tone="error" message={t('web.history.loadFailed')} />
                <GhostButton label={t('web.history.retry')} onPress={() => void query.refetch()} />
              </View>
            ) : term ? (
              <HistoryListNoMatch onClearSearch={() => setRaw('')} />
            ) : (
              <HistoryListEmpty />
            )
          }
          ListFooterComponent={
            query.hasNextPage ? (
              // The rows already loaded stay exactly where they are; pressing again
              // is the whole recovery from a page that did not arrive.
              <View className="gap-2 pt-4">
                {query.isFetchNextPageError ? (
                  <InlineNotice tone="error" message={t('web.history.loadMoreFailed')} />
                ) : null}
                <GhostButton
                  label={t('web.history.loadMore')}
                  disabled={query.isFetchingNextPage}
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
