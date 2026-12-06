/**
 * Glossaries: the reader's named lists of terms, or the chosen team's, newest first —
 * web's list. A row names the glossary, then its language and term count, and says
 * "Off" when it is not used while translating; what you do to a glossary is on its
 * own page, so a row carries no buttons.
 *
 * New glossary is outline, as on web, and gone at the ceiling rather than disabled:
 * the screen spends no accent until the create sheet opens, whose Create is then the
 * one. A glossary just deleted is said here, where its page lands.
 */

import { useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import { BookOpen } from 'lucide-react-native';
import { GLOSSARY_LIMITS, TEAM_LIMITS, type Glossary } from '@chatofy/types';
import { listGlossaries } from '@/clients/api-client';
import { Icon } from '@/components/ui/icon';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { leaveLibraryNotice, useLibraryNotice } from '@/history/library-notice';
import { useT } from '@/i18n/locale-provider';
import { languageNameKey } from '@/translate/status-text';
import { useWorkspace } from '@/teams/workspace-provider';
import { glossaryKey } from '@/teams/library-keys';
import { GhostButton } from '@/ui/components/ghost-button';
import { InlineNotice } from '@/ui/components/inline-notice';
import { ListRow } from '@/ui/components/list-row';
import { CreateGlossarySheet } from './create-glossary-sheet';
import { LibraryHeader } from './library-header';

const FILL = { flex: 1 } as const;

export function GlossaryList() {
  const t = useT();
  const router = useRouter();
  const { teamId, team } = useWorkspace();
  const [creating, setCreating] = useState(false);
  const [notice] = useLibraryNotice('glossaries');
  const query = useQuery({
    queryKey: glossaryKey(teamId),
    queryFn: () => listGlossaries(teamId),
  });
  const glossaries = query.data?.glossaries ?? [];
  // The same ceiling web counts (20 either way); a team's is its own constant.
  const full =
    glossaries.length >=
    (team ? TEAM_LIMITS.MAX_GLOSSARIES_PER_TEAM : GLOSSARY_LIMITS.MAX_GLOSSARIES_PER_OWNER);

  const open = (glossary: Pick<Glossary, 'id'>) =>
    router.push(`/history/glossary/${encodeURIComponent(glossary.id)}` as Href);

  const describe = (g: Glossary) =>
    [
      t(languageNameKey(g.sourceLang)),
      t('web.glossary.termCount', { count: g.itemCount }),
      g.isActive ? null : t('web.glossary.badgeInactive'),
    ]
      .filter(Boolean)
      .join(' · ');

  return (
    <View className="flex-1 bg-background">
      <SafeAreaView edges={['top', 'left', 'right']} style={FILL}>
        <FlatList
          data={glossaries}
          keyExtractor={(g) => g.id}
          contentContainerClassName="grow px-4 pb-8"
          refreshControl={
            <RefreshControl
              refreshing={query.isRefetching}
              onRefresh={() => void query.refetch()}
            />
          }
          ListHeaderComponent={
            <View className="gap-4 pb-4 pt-2">
              <LibraryHeader current="glossary" />
              {notice ? <InlineNotice message={notice} /> : null}
              {query.isSuccess && !full ? (
                <GhostButton label={t('web.glossary.new')} onPress={() => setCreating(true)} />
              ) : null}
            </View>
          }
          renderItem={({ item }) => (
            <ListRow title={item.name} subtitle={describe(item)} onPress={() => open(item)} />
          )}
          ListEmptyComponent={
            query.isPending ? (
              <View
                accessible
                accessibilityLabel={t('web.glossary.title')}
                accessibilityState={{ busy: true }}
                className="gap-2"
              >
                <Skeleton className="h-10" />
                <Skeleton className="h-10" />
              </View>
            ) : query.isError ? (
              <View className="gap-4">
                <InlineNotice tone="error" message={t('web.glossary.loadFailed')} />
                <GhostButton label={t('web.error.retry')} onPress={() => void query.refetch()} />
              </View>
            ) : (
              <View className="items-center gap-4 px-6 pt-6">
                <Icon as={BookOpen} size={48} strokeWidth={1.25} className="text-border-strong" />
                <Text className="text-center text-base font-semibold">
                  {t('web.glossary.emptyTitle')}
                </Text>
                <Text className="text-center text-base text-muted-foreground">
                  {t('web.glossary.emptyList')}
                </Text>
              </View>
            )
          }
        />
      </SafeAreaView>
      <CreateGlossarySheet
        visible={creating}
        onClose={() => setCreating(false)}
        onCreated={(glossary) => {
          setCreating(false);
          leaveLibraryNotice('glossary', t('web.glossary.created', { name: glossary.name }));
          open(glossary);
        }}
      />
    </View>
  );
}
