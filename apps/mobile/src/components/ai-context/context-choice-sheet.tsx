/**
 * Choosing the AI Context a conversation starts with: None, then the reader's own
 * contexts, then each team's under the team's name. The chosen one is marked with the
 * ink bar `ListRow` draws; choosing closes the sheet. With no context anywhere it says
 * so and offers to make one in More › AI Context, as web's library does.
 */

import { ActivityIndicator, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import type { TranslationContext } from '@chatofy/types';
import { Text } from '@/components/ui/text';
import { useT } from '@/i18n/locale-provider';
import { allContexts, type AvailableContexts } from '@/ai-context/context-hints';
import { BottomSheet } from '@/ui/components/bottom-sheet';
import { GhostButton } from '@/ui/components/ghost-button';
import { InlineNotice } from '@/ui/components/inline-notice';
import { ListRow } from '@/ui/components/list-row';

interface ContextChoiceSheetProps {
  visible: boolean;
  onClose: () => void;
  available: AvailableContexts | undefined;
  loading: boolean;
  failed: boolean;
  onRetry: () => void;
  chosenId: string | null;
  onChoose: (contextId: string | null) => void;
}

export function ContextChoiceSheet({
  visible,
  onClose,
  available,
  loading,
  failed,
  onRetry,
  chosenId,
  onChoose,
}: ContextChoiceSheetProps) {
  const t = useT();
  const router = useRouter();
  const pick = (id: string | null) => {
    onChoose(id);
    onClose();
  };
  const rows = (contexts: TranslationContext[]) =>
    contexts.map((context) => (
      <ListRow
        key={context.id}
        title={context.name}
        subtitle={context.topic ?? undefined}
        selected={context.id === chosenId}
        onPress={() => pick(context.id)}
      />
    ));

  return (
    <BottomSheet
      visible={visible}
      title={t('web.translate.context')}
      closeLabel={t('web.history.cancel')}
      onClose={onClose}
    >
      <ListRow
        title={t('web.translate.contextNone')}
        selected={chosenId === null}
        onPress={() => pick(null)}
      />
      {loading ? (
        <ActivityIndicator className="my-4 text-muted-foreground" />
      ) : failed ? (
        <View className="gap-2">
          <InlineNotice tone="error" message={t('web.translate.contextUnavailable')} />
          <GhostButton label={t('web.history.retry')} onPress={onRetry} />
        </View>
      ) : available && allContexts(available).length === 0 ? (
        <View className="gap-2 pt-2">
          <Text className="text-base text-prose">{t('web.preferences.aiContext.empty')}</Text>
          <GhostButton
            variant="link"
            label={t('web.preferences.aiContext.new')}
            onPress={() => {
              onClose();
              router.push('/settings/ai-context/new' as Href);
            }}
          />
        </View>
      ) : available ? (
        <>
          {rows(available.personal)}
          {available.teams
            .filter((team) => team.contexts.length > 0)
            .map((team) => (
              <View key={team.teamId} className="gap-1 pt-2">
                <Text className="text-xs font-semibold uppercase text-muted-foreground">
                  {team.name}
                </Text>
                {rows(team.contexts)}
              </View>
            ))}
        </>
      ) : null}
    </BottomSheet>
  );
}
