/**
 * One glossary, as web's detail pane: its language and description, whether it is
 * used while translating, Add term, then its terms — each the original, an arrow, how
 * it should come out and in which language. A term opens to be edited or deleted
 * (deleting asks first); the bar's trash deletes the glossary, after a confirm.
 *
 * The screen spends no accent: Add term is outline, as on web, and gone at the
 * ceiling. Outcomes — created, turned on or off, a term added, saved or deleted — are
 * said in a line at the top, where web toasts them.
 *
 * A team glossary the reader cannot edit shows none of the controls, only a View only
 * mark; its terms stay readable.
 */

import { useEffect, useState } from 'react';
import { FlatList, Pressable, TextInput, View } from 'react-native';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Search, Trash2 } from 'lucide-react-native';
import { GLOSSARY_LIMITS, type GlossaryItem } from '@chatofy/types';
import {
  deleteGlossary,
  deleteGlossaryItem,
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
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Text } from '@/components/ui/text';
import { leaveLibraryNotice, useLibraryNotice } from '@/history/library-notice';
import { useT } from '@/i18n/locale-provider';
import { languageNameKey } from '@/translate/status-text';
import { ConfirmSheet } from '@/ui/components/confirm-sheet';
import { GhostButton } from '@/ui/components/ghost-button';
import { InlineNotice } from '@/ui/components/inline-notice';
import { useSheetHandoff } from '@/ui/components/use-sheet-handoff';
import { useFieldRecess } from '@/ui/elevation';

type Sheet = 'term' | 'deleteTerm' | 'deleteGlossary';

/** Web's filter: case-blind, matching the original or the translation as written. */
function matches(item: GlossaryItem, query: string): boolean {
  const q = query.trim().toLowerCase();
  return (
    !q || item.original.toLowerCase().includes(q) || item.translation.toLowerCase().includes(q)
  );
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
  const { open, setOpen, handOff, onDismiss } = useSheetHandoff<Sheet>();
  const [editing, setEditing] = useState<GlossaryItem | null>(null);
  const [deleting, setDeleting] = useState<GlossaryItem | null>(null);
  const [notice, setNotice] = useLibraryNotice('glossary');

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
    onSuccess: async (_, isActive) => {
      const name = glossary?.name ?? '';
      setNotice(
        isActive ? t('web.glossary.turnedOn', { name }) : t('web.glossary.turnedOff', { name }),
      );
      await queryClient.invalidateQueries({ queryKey: glossaryKey(teamId), exact: true });
    },
  });

  const remove = useMutation({
    mutationFn: () => deleteGlossary(glossaryId, teamId),
    onSuccess: () => {
      // Leave first: once the refreshed list drops this glossary, the screen would
      // otherwise draw its not-found notice for the frames before Back lands.
      setOpen(null);
      leaveLibraryNotice('glossaries', t('web.glossary.deleted', { name: glossary?.name ?? '' }));
      router.back();
      void queryClient.invalidateQueries({ queryKey: glossaryKey(teamId), exact: true });
    },
  });

  const removeTerm = useMutation({
    mutationFn: (item: GlossaryItem) => deleteGlossaryItem(glossaryId, item.id, teamId),
    onSuccess: async (_, item) => {
      setOpen(null);
      setNotice(t('web.glossary.termDeleted', { term: item.original }));
      await queryClient.invalidateQueries({ queryKey: termsQueryKey(glossaryId) });
      await queryClient.invalidateQueries({ queryKey: glossaryKey(teamId), exact: true });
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
                label={`${t('web.glossary.delete')} ${glossary.name}`}
                onPress={() => {
                  remove.reset();
                  setOpen('deleteGlossary');
                }}
              />
            )
          : undefined,
    });
    // `remove.reset` and `setOpen` are stable for the screen's life.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigation, glossary, canEdit, t]);

  if (glossaries.isPending) {
    return (
      <View accessibilityState={{ busy: true }} className="flex-1 gap-4 bg-background p-4">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-12" />
        <Skeleton className="h-10" />
        <Skeleton className="h-10" />
      </View>
    );
  }

  if (!glossary) {
    return (
      <View className="flex-1 justify-center gap-4 bg-background p-4">
        <InlineNotice tone="error" message={t('web.glossary.loadFailed')} />
        <GhostButton label={t('web.error.retry')} onPress={() => void glossaries.refetch()} />
      </View>
    );
  }

  const all = items.data?.items ?? [];
  const shown = all.filter((item) => matches(item, filter));
  // From the glossary's own count, which is loaded before its terms: a full glossary
  // never offers Add term while its terms are loading or failed to load.
  const atLimit =
    (items.isSuccess ? all.length : glossary.itemCount) >= GLOSSARY_LIMITS.MAX_ITEMS_PER_GLOSSARY;

  const openTerm = (item: GlossaryItem | null) => {
    setEditing(item);
    setOpen('term');
  };

  const header = (
    <View className="gap-4 pb-2 pt-2">
      {notice ? <InlineNotice message={notice} /> : null}
      <View className="gap-1">
        <Text className="text-sm text-muted-foreground">
          {t(languageNameKey(glossary.sourceLang))}
        </Text>
        {glossary.description ? (
          <Text className="text-base text-muted-foreground">{glossary.description}</Text>
        ) : null}
      </View>
      {canEdit ? (
        <>
          <Switch
            label={t('web.glossary.activeLabel')}
            value={toggle.isPending ? toggle.variables : glossary.isActive}
            disabled={toggle.isPending}
            onValueChange={(next) => toggle.mutate(next)}
          />
          {toggle.isError ? (
            <InlineNotice
              tone="error"
              message={t('web.glossary.toggleFailed', { name: glossary.name })}
            />
          ) : null}
          {atLimit ? null : (
            <GhostButton label={t('web.glossary.addTerm')} onPress={() => openTerm(null)} />
          )}
        </>
      ) : (
        <View className="self-start rounded-full bg-secondary px-2 py-1">
          <Text className="text-xs font-medium">{t('web.glossary.viewOnly')}</Text>
        </View>
      )}
      <Text accessibilityRole="header" className="pt-2 text-base font-medium">
        {t('web.glossary.termsHeading')}
        {items.isSuccess ? (
          <Text className="font-normal text-muted-foreground">{` (${all.length})`}</Text>
        ) : null}
      </Text>
      {items.isSuccess && all.length > 0 ? (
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
        data={items.isSuccess ? shown : []}
        keyExtractor={(item) => item.id}
        keyboardShouldPersistTaps="handled"
        contentContainerClassName="px-4 pb-8"
        ListHeaderComponent={header}
        renderItem={({ item }) => {
          const lang = t(languageNameKey(item.targetLang));
          // The row's whole content, as web's list reads it; editing is the hint.
          const spoken = [
            `${item.original} ${t('web.glossary.translatesTo')} ${item.translation} (${lang})`,
            item.notes,
          ]
            .filter(Boolean)
            .join(', ');
          return (
            <Pressable
              onPress={canEdit ? () => openTerm(item) : undefined}
              disabled={!canEdit}
              accessibilityRole={canEdit ? 'button' : 'text'}
              accessibilityLabel={spoken}
              accessibilityHint={
                canEdit ? t('web.glossary.editTermNamed', { term: item.original }) : undefined
              }
              className="gap-1 border-b border-border py-4 active:bg-muted"
            >
              <Text className="text-base">
                <Text className="font-medium">{item.original}</Text>
                <Text className="text-sm text-muted-foreground">{'  →  '}</Text>
                {item.translation}
                <Text className="text-sm text-muted-foreground">{`  (${lang})`}</Text>
              </Text>
              {item.notes ? (
                <Text numberOfLines={1} className="text-sm text-muted-foreground">
                  {item.notes}
                </Text>
              ) : null}
            </Pressable>
          );
        }}
        ListEmptyComponent={
          items.isPending ? (
            <View accessibilityState={{ busy: true }} className="gap-2">
              <Skeleton className="h-10" />
              <Skeleton className="h-10" />
              <Skeleton className="h-10" />
            </View>
          ) : items.isError ? (
            <View className="gap-4">
              <InlineNotice tone="error" message={t('web.glossary.loadTermsFailed')} />
              <GhostButton label={t('web.error.retry')} onPress={() => void items.refetch()} />
            </View>
          ) : (
            <Text className="py-4 text-base text-muted-foreground">
              {filter ? t('web.glossary.noTermsMatch') : t('web.glossary.noTerms')}
            </Text>
          )
        }
      />

      <TermSheet
        glossary={glossary}
        editing={editing}
        visible={open === 'term'}
        onClose={() => setOpen(null)}
        onDismiss={onDismiss}
        onSaved={setNotice}
        onDelete={(item) => {
          setDeleting(item);
          removeTerm.reset();
          handOff('deleteTerm');
        }}
      />

      <ConfirmSheet
        visible={open === 'deleteTerm'}
        title={t('web.chrome.confirmTitleNamed', {
          action: t('web.glossary.delete'),
          name: deleting?.original ?? '',
        })}
        message={t('web.chrome.confirmIrreversible')}
        confirmLabel={removeTerm.isPending ? t('web.glossary.deleting') : t('web.glossary.delete')}
        cancelLabel={t('web.glossary.cancel')}
        busy={removeTerm.isPending}
        error={removeTerm.isError ? t('web.glossary.termDeleteFailed') : null}
        onConfirm={() => deleting && removeTerm.mutate(deleting)}
        onCancel={() => setOpen(null)}
        onDismiss={onDismiss}
      />

      <ConfirmSheet
        visible={open === 'deleteGlossary'}
        title={t('web.chrome.confirmTitleNamed', {
          action: t('web.glossary.delete'),
          name: glossary.name,
        })}
        message={t('web.glossary.deleteConsequence')}
        confirmLabel={remove.isPending ? t('web.glossary.deleting') : t('web.glossary.delete')}
        cancelLabel={t('web.glossary.cancel')}
        busy={remove.isPending}
        error={remove.isError ? t('web.glossary.deleteFailed') : null}
        onConfirm={() => remove.mutate()}
        onCancel={() => setOpen(null)}
        onDismiss={onDismiss}
      />
    </View>
  );
}
