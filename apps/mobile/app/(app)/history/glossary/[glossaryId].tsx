/**
 * One glossary: whether it is used while translating, then its terms — each the
 * original, an arrow, and how it should come out. Add term is the screen's one action;
 * a term opens to be edited or deleted; the header's menu deletes the glossary.
 *
 * A glossary shared by a team the reader cannot edit is shown read-only, as on web.
 */

import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, TextInput, View } from 'react-native';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Search, Trash2 } from 'lucide-react-native';
import { GLOSSARY_LIMITS, type GlossaryItem } from '@chatofy/types';
import {
  deleteGlossary,
  listGlossaries,
  listGlossaryItems,
  patchGlossary,
} from '@/clients/api-client';
import { useWorkspace } from '@/teams/workspace-provider';
import { glossaryKey } from '@/teams/library-keys';
import { canEditRow } from '@/teams/team-permissions';
import { TermSheet, termsQueryKey } from '@/components/library/term-sheet';
import { HeaderAction } from '@/components/ui/header-action';
import { Icon } from '@/components/ui/icon';
import { Switch } from '@/components/ui/switch';
import { Text } from '@/components/ui/text';
import { useT } from '@/i18n/locale-provider';
import { languageNameKey } from '@/translate/status-text';
import { ConfirmSheet } from '@/ui/components/confirm-sheet';
import { GhostButton } from '@/ui/components/ghost-button';
import { InlineNotice } from '@/ui/components/inline-notice';
import { PrimaryButton } from '@/ui/components/primary-button';
import { useFieldRecess } from '@/ui/elevation';

/** Case- and accent-blind, so "pho" finds "phở". */
function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLocaleLowerCase();
}

export default function GlossaryDetailScreen() {
  const t = useT();
  const router = useRouter();
  const navigation = useNavigation();
  const queryClient = useQueryClient();
  const { teamId } = useWorkspace();
  const recess = useFieldRecess();
  const { glossaryId } = useLocalSearchParams<{ glossaryId: string }>();
  const [filter, setFilter] = useState('');
  const [sheet, setSheet] = useState<{ editing: GlossaryItem | null } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const glossaries = useQuery({
    queryKey: glossaryKey(teamId),
    queryFn: () => listGlossaries(teamId),
  });
  const glossary = glossaries.data?.glossaries.find((g) => g.id === glossaryId);
  const canEdit = glossary ? canEditRow(glossary) : true;

  const items = useQuery({
    queryKey: termsQueryKey(glossaryId),
    queryFn: () => listGlossaryItems(glossaryId, teamId),
    enabled: typeof glossaryId === 'string' && glossaryId.length > 0,
  });

  const toggle = useMutation({
    mutationFn: (isActive: boolean) => patchGlossary(glossaryId, { isActive }, teamId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: glossaryKey(teamId), exact: true }),
  });

  const remove = useMutation({
    mutationFn: () => deleteGlossary(glossaryId, teamId),
    onSuccess: () => {
      // Leave first: once the refreshed list drops this glossary, the screen would
      // otherwise draw its not-found notice for the frames before Back lands.
      setConfirmDelete(false);
      router.back();
      void queryClient.invalidateQueries({ queryKey: glossaryKey(teamId), exact: true });
    },
  });

  useEffect(() => {
    navigation.setOptions({
      title: glossary?.name ?? '',
      headerRight:
        glossary && canEdit
          ? () => (
              <HeaderAction
                icon={Trash2}
                label={t('web.glossary.delete')}
                onPress={() => {
                  remove.reset();
                  setConfirmDelete(true);
                }}
              />
            )
          : undefined,
    });
    // `remove.reset` is stable for the mutation's life.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigation, glossary, canEdit, t]);

  if (glossaries.isPending) {
    return (
      <View className="flex-1 items-center justify-center bg-background">
        <ActivityIndicator className="text-muted-foreground" />
      </View>
    );
  }

  if (!glossary) {
    return (
      <View className="flex-1 justify-center gap-4 bg-background p-4">
        <InlineNotice tone="error" message={t('web.glossary.loadFailed')} />
        <GhostButton label={t('web.history.retry')} onPress={() => void glossaries.refetch()} />
      </View>
    );
  }

  const all = items.data?.items ?? [];
  const needle = fold(filter.trim());
  const shown = needle
    ? all.filter((item) => fold(`${item.original} ${item.translation}`).includes(needle))
    : all;
  const full = all.length >= GLOSSARY_LIMITS.MAX_ITEMS_PER_GLOSSARY;

  const header = (
    <View className="gap-4 pb-2 pt-2">
      {glossary.description ? (
        <Text className="text-base text-prose">{glossary.description}</Text>
      ) : null}
      <Text className="text-sm text-muted-foreground">
        {[
          t(languageNameKey(glossary.sourceLang)),
          t('web.glossary.termCount', { count: String(glossary.itemCount) }),
          canEdit ? null : t('web.glossary.viewOnly'),
        ]
          .filter(Boolean)
          .join(' · ')}
      </Text>
      <Switch
        label={t('web.glossary.activeLabel')}
        value={toggle.isPending ? toggle.variables : glossary.isActive}
        disabled={!canEdit || toggle.isPending}
        onValueChange={(next) => toggle.mutate(next)}
      />
      {toggle.isError ? (
        <InlineNotice
          tone="error"
          message={t('web.glossary.toggleFailed', { name: glossary.name })}
        />
      ) : null}
      {canEdit ? (
        <PrimaryButton
          label={t('web.glossary.addTerm')}
          disabled={full}
          onPress={() => setSheet({ editing: null })}
        />
      ) : null}
      <Text
        accessibilityRole="header"
        className="pt-2 text-xs font-semibold uppercase text-muted-foreground"
      >
        {t('web.glossary.termsHeading')}
      </Text>
      {all.length > 0 ? (
        <View
          style={recess}
          className="min-h-12 flex-row items-center gap-2 rounded-md border border-border bg-card px-4"
        >
          <Icon as={Search} size={18} className="text-muted-foreground" />
          <TextInput
            value={filter}
            onChangeText={setFilter}
            placeholder={t('web.glossary.filterTerms')}
            accessibilityLabel={t('web.glossary.filterTerms')}
            autoCapitalize="none"
            autoCorrect={false}
            className="flex-1 py-2 font-sans text-md text-foreground placeholder:text-muted-foreground"
          />
        </View>
      ) : null}
    </View>
  );

  return (
    <View className="flex-1 bg-background">
      <FlatList
        contentInsetAdjustmentBehavior="automatic"
        data={shown}
        keyExtractor={(item) => item.id}
        keyboardShouldPersistTaps="handled"
        contentContainerClassName="px-4 pb-8"
        ListHeaderComponent={header}
        renderItem={({ item }) => (
          <Pressable
            onPress={canEdit ? () => setSheet({ editing: item }) : undefined}
            disabled={!canEdit}
            accessibilityRole={canEdit ? 'button' : 'text'}
            accessibilityLabel={
              canEdit
                ? t('web.glossary.editTermNamed', { term: item.original })
                : `${item.original} ${t('web.glossary.translatesTo')} ${item.translation}`
            }
            className="gap-1 border-b border-border py-4 active:bg-muted"
          >
            <Text className="text-md font-medium">{item.original}</Text>
            <Text className="text-base">
              <Text className="text-muted-foreground">→ </Text>
              {item.translation}
              <Text className="text-sm text-muted-foreground">
                {`  ${t(languageNameKey(item.targetLang))}`}
              </Text>
            </Text>
            {item.notes ? <Text className="text-sm text-prose">{item.notes}</Text> : null}
          </Pressable>
        )}
        ListEmptyComponent={
          items.isPending ? (
            <ActivityIndicator className="mt-4 text-muted-foreground" />
          ) : items.isError ? (
            <View className="gap-4">
              <InlineNotice tone="error" message={t('web.glossary.loadTermsFailed')} />
              <GhostButton label={t('web.history.retry')} onPress={() => void items.refetch()} />
            </View>
          ) : (
            <Text className="py-4 text-base text-prose">
              {needle ? t('web.glossary.noTermsMatch') : t('web.glossary.noTerms')}
            </Text>
          )
        }
      />

      <TermSheet
        glossary={glossary}
        editing={sheet?.editing ?? null}
        visible={sheet !== null}
        onClose={() => setSheet(null)}
      />

      <ConfirmSheet
        visible={confirmDelete}
        title={t('web.glossary.delete')}
        message={t('web.glossary.deleteConsequence')}
        confirmLabel={remove.isPending ? t('web.glossary.deleting') : t('web.glossary.delete')}
        cancelLabel={t('web.glossary.cancel')}
        busy={remove.isPending}
        error={remove.isError ? t('web.glossary.deleteFailed') : null}
        onConfirm={() => remove.mutate()}
        onCancel={() => setConfirmDelete(false)}
      />
    </View>
  );
}
