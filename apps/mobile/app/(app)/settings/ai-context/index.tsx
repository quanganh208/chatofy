/**
 * AI Contexts: what the translator should know before a conversation starts, saved
 * by name — web's AI Context tab. New context is the screen's one action; a row opens
 * its editor and sums the context up as web's row does (topic · terms · linked
 * glossary). At the ceiling the button is disabled and says why, rather than being a
 * dead control. A context just saved or deleted in its editor is said here.
 */

import { useCallback } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, View } from 'react-native';
import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import type { Translate } from '@chatofy/i18n';
import { CONTEXT_LIMITS, TEAM_LIMITS, type TranslationContext } from '@chatofy/types';
import { contextOutcome, type ContextOutcome } from '@/ai-context/context-outcome-notice';
import { listTranslationContexts } from '@/clients/api-client';
import { SettingsLede } from '@/components/settings/settings-lede';
import { useTransientNotice } from '@/components/settings/use-transient-notice';
import { WorkspaceSwitcher } from '@/components/teams/workspace-switcher';
import { Text } from '@/components/ui/text';
import { useT } from '@/i18n/locale-provider';
import { GhostButton } from '@/ui/components/ghost-button';
import { InlineNotice } from '@/ui/components/inline-notice';
import { ListRow } from '@/ui/components/list-row';
import { PrimaryButton } from '@/ui/components/primary-button';

import { useWorkspace } from '@/teams/workspace-provider';
import { contextKey } from '@/teams/library-keys';
import { canEditRow } from '@/teams/team-permissions';

/** Web's `summaryOf`, with the term count worded through the dictionary. */
function summaryOf(context: TranslationContext, t: Translate): string {
  const parts: string[] = [];
  if (context.topic) parts.push(context.topic);
  if (context.hotwords.length) {
    parts.push(t('web.glossary.termCount', { count: String(context.hotwords.length) }));
  }
  if (context.linkedGlossaryName) parts.push(context.linkedGlossaryName);
  if (!canEditRow(context)) parts.push(t('web.preferences.aiContext.viewOnly'));
  return parts.join(' · ');
}

export default function AiContextListScreen() {
  const t = useT();
  const router = useRouter();
  const { teamId, team } = useWorkspace();
  const outcome = useTransientNotice<ContextOutcome>();
  const { show } = outcome;
  useFocusEffect(
    useCallback(() => {
      const taken = contextOutcome.take();
      if (taken) show(taken);
    }, [show]),
  );
  const query = useQuery({
    queryKey: contextKey(teamId),
    queryFn: () => listTranslationContexts(teamId),
  });
  const contexts = query.data?.contexts ?? [];
  const full =
    contexts.length >=
    (team ? TEAM_LIMITS.MAX_CONTEXTS_PER_TEAM : CONTEXT_LIMITS.MAX_CONTEXTS_PER_OWNER);
  const open = (id: string) =>
    router.push(`/settings/ai-context/${encodeURIComponent(id)}` as Href);

  return (
    <FlatList
      contentInsetAdjustmentBehavior="automatic"
      className="flex-1 bg-background"
      data={contexts}
      keyExtractor={(context) => context.id}
      contentContainerClassName="grow px-4 pb-8"
      refreshControl={
        <RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} />
      }
      ListHeaderComponent={
        <View className="gap-4 pb-4 pt-4">
          <SettingsLede text={t('web.preferences.aiContextDescription')} />
          <WorkspaceSwitcher />
          {outcome.notice ? (
            <InlineNotice
              message={t(
                outcome.notice.kind === 'saved'
                  ? 'web.settings.contextSaved'
                  : 'web.settings.contextDeleted',
                { name: outcome.notice.name },
              )}
            />
          ) : null}
          <Text className="text-base text-prose">
            {t(team ? 'web.preferences.aiContextHintTeam' : 'web.preferences.aiContextHint')}
          </Text>
          {query.isSuccess ? (
            <>
              <PrimaryButton
                label={t('web.preferences.aiContext.new')}
                disabled={full}
                onPress={() => open('new')}
              />
              {full ? (
                <Text className="text-sm text-prose">
                  {t('web.preferences.aiContext.limitReached')}
                </Text>
              ) : null}
            </>
          ) : null}
          {contexts.length > 0 ? (
            <Text
              accessibilityRole="header"
              className="pt-2 text-xs font-semibold uppercase text-muted-foreground"
            >
              {t('web.preferences.aiContext.libraryTitle')}
            </Text>
          ) : null}
        </View>
      }
      renderItem={({ item }) => (
        <ListRow
          title={item.name}
          subtitle={summaryOf(item, t) || undefined}
          onPress={() => open(item.id)}
        />
      )}
      ListEmptyComponent={
        query.isPending ? (
          <ActivityIndicator className="mt-8 text-muted-foreground" />
        ) : query.isError ? (
          <View className="gap-4">
            <InlineNotice tone="error" message={t('web.preferences.aiContext.loadFailed')} />
            <GhostButton label={t('web.history.retry')} onPress={() => void query.refetch()} />
          </View>
        ) : (
          <Text className="pt-4 text-center text-base text-prose">
            {t('web.preferences.aiContext.empty')}
          </Text>
        )
      }
    />
  );
}
