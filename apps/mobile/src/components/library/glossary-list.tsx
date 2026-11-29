/**
 * Glossaries: the reader's named lists of terms, newest first. A row names the
 * glossary, its term count and its language, and says "Off" when it is not used while
 * translating. New glossary is the screen's one action, so it carries the accent.
 */

import { useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import { GLOSSARY_LIMITS, TEAM_LIMITS, type Glossary } from '@chatofy/types';
import { listGlossaries } from '@/clients/api-client';
import { Text } from '@/components/ui/text';
import { useT } from '@/i18n/locale-provider';
import { languageNameKey } from '@/translate/status-text';
import { GhostButton } from '@/ui/components/ghost-button';
import { InlineNotice } from '@/ui/components/inline-notice';
import { ListRow } from '@/ui/components/list-row';
import { PrimaryButton } from '@/ui/components/primary-button';
import { CreateGlossarySheet } from './create-glossary-sheet';
import { useWorkspace } from '@/teams/workspace-provider';
import { glossaryKey } from '@/teams/library-keys';
import { canEditRow } from '@/teams/team-permissions';
import { LibraryHeader } from './library-header';

const FILL = { flex: 1 } as const;

export function GlossaryList() {
  const t = useT();
  const router = useRouter();
  const { teamId, team } = useWorkspace();
  const [creating, setCreating] = useState(false);
  const query = useQuery({
    queryKey: glossaryKey(teamId),
    queryFn: () => listGlossaries(teamId),
  });
  const glossaries = query.data?.glossaries ?? [];
  const full =
    glossaries.length >=
    (team ? TEAM_LIMITS.MAX_GLOSSARIES_PER_TEAM : GLOSSARY_LIMITS.MAX_GLOSSARIES_PER_OWNER);

  const open = (glossary: Pick<Glossary, 'id'>) =>
    router.push(`/history/glossary/${encodeURIComponent(glossary.id)}` as Href);

  const describe = (g: Glossary) =>
    [
      t('web.glossary.termCount', { count: String(g.itemCount) }),
      t(languageNameKey(g.sourceLang)),
      g.isActive ? null : t('web.glossary.badgeInactive'),
      canEditRow(g) ? null : t('web.glossary.viewOnly'),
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
              {query.isSuccess ? (
                <PrimaryButton
                  label={t('web.glossary.new')}
                  disabled={full}
                  onPress={() => setCreating(true)}
                />
              ) : null}
            </View>
          }
          renderItem={({ item }) => (
            <ListRow title={item.name} subtitle={describe(item)} onPress={() => open(item)} />
          )}
          ListEmptyComponent={
            query.isPending ? (
              <ActivityIndicator className="mt-8 text-muted-foreground" />
            ) : query.isError ? (
              <View className="gap-4">
                <InlineNotice tone="error" message={t('web.glossary.loadFailed')} />
                <GhostButton label={t('web.history.retry')} onPress={() => void query.refetch()} />
              </View>
            ) : (
              <View className="items-center gap-2 px-6 pt-8">
                <Text className="text-center text-md font-semibold">
                  {t('web.glossary.emptyTitle')}
                </Text>
                <Text className="text-center text-base text-prose">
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
          open(glossary);
        }}
      />
    </View>
  );
}
