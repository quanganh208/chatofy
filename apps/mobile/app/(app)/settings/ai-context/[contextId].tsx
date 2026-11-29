/**
 * One AI Context, written or edited: its name, what conversations under it are
 * about, the names and terms to expect (one per line), a glossary whose terms guide
 * the translation, and the tone. `new` as the id starts an empty draft.
 *
 * Save is the screen's one action. A failed save keeps the draft — what was typed is
 * the expensive part. Delete sits in the header, behind a confirm. A team context the
 * reader cannot edit opens read-only.
 */

import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Trash2 } from 'lucide-react-native';
import { CONTEXT_LIMITS } from '@chatofy/types';
import {
  canSave,
  draftOf,
  emptyDraft,
  keywordTooLong,
  keywordsOf,
  requestOf,
  tooManyKeywords,
  type ContextDraft,
  type ContextStyle,
} from '@/ai-context/context-draft';
import { availableContextsKey } from '@/ai-context/use-ai-context-choice';
import {
  deleteTranslationContext,
  listGlossaries,
  listTranslationContexts,
  saveTranslationContext,
} from '@/clients/api-client';
import { SettingsGroup } from '@/components/settings/settings-group';
import { HeaderAction } from '@/components/ui/header-action';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useT } from '@/i18n/locale-provider';
import { cn } from '@/lib/utils';
import { ConfirmSheet } from '@/ui/components/confirm-sheet';
import { GhostButton } from '@/ui/components/ghost-button';
import { InlineNotice } from '@/ui/components/inline-notice';
import { PrimaryButton } from '@/ui/components/primary-button';
import { TextField } from '@/ui/components/text-field';
import { useWorkspace } from '@/teams/workspace-provider';
import { contextKey, glossaryKey } from '@/teams/library-keys';
import { canEditRow } from '@/teams/team-permissions';

const STYLES: ContextStyle[] = ['neutral', 'formal', 'casual'];
const STYLE_LABEL = {
  neutral: 'web.translate.registerNeutral',
  formal: 'web.translate.registerFormal',
  casual: 'web.translate.registerCasual',
} as const;

export default function AiContextEditorScreen() {
  const t = useT();
  const { contextId } = useLocalSearchParams<{ contextId: string }>();
  const { teamId } = useWorkspace();
  const contexts = useQuery({
    queryKey: contextKey(teamId),
    queryFn: () => listTranslationContexts(teamId),
  });
  const stored = contexts.data?.contexts.find((c) => c.id === contextId) ?? null;

  if (contextId !== 'new' && !stored) {
    // Loaded without it: the moment between a delete and the screen leaving, which
    // must not navigate on its own, or Back after the delete would pop one too many.
    if (contexts.isSuccess) return <View className="flex-1 bg-background" />;
    return (
      <View className="flex-1 gap-4 bg-background px-4 pt-4">
        {contexts.isError ? (
          <>
            <InlineNotice tone="error" message={t('web.preferences.aiContext.loadFailed')} />
            <GhostButton label={t('web.history.retry')} onPress={() => void contexts.refetch()} />
          </>
        ) : (
          <ActivityIndicator className="mt-8 text-muted-foreground" />
        )}
      </View>
    );
  }
  // Keyed, so the form starts from the stored context once it has loaded.
  return (
    <Editor
      key={stored?.id ?? 'new'}
      initial={stored ? draftOf(stored) : null}
      existing={stored !== null}
      readOnly={stored ? !canEditRow(stored) : false}
    />
  );
}

function Editor({
  initial,
  existing,
  readOnly,
}: {
  /** The stored context's draft; null starts a new one with a fresh id. */
  initial: ContextDraft | null;
  existing: boolean;
  readOnly: boolean;
}) {
  const t = useT();
  const router = useRouter();
  const navigation = useNavigation();
  const queryClient = useQueryClient();
  const { teamId } = useWorkspace();
  const [draft, setDraft] = useState(() => initial ?? emptyDraft(globalThis.crypto.randomUUID()));
  const [confirmDelete, setConfirmDelete] = useState(false);
  const glossaries = useQuery({
    queryKey: glossaryKey(teamId),
    queryFn: () => listGlossaries(teamId),
  });
  const set = (patch: Partial<ContextDraft>) => setDraft((d) => ({ ...d, ...patch }));

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: contextKey(teamId) });
    await queryClient.invalidateQueries({ queryKey: availableContextsKey });
  };

  const save = useMutation({
    mutationFn: () => saveTranslationContext(draft.id, requestOf(draft), teamId),
    onSuccess: async () => {
      await refresh();
      router.back();
    },
  });

  const remove = useMutation({
    mutationFn: () => deleteTranslationContext(draft.id, teamId),
    onSuccess: async () => {
      await refresh();
      setConfirmDelete(false);
      router.back();
    },
  });

  useEffect(() => {
    navigation.setOptions({
      title: existing && initial ? initial.name : t('web.preferences.aiContext.new'),
      headerRight:
        existing && !readOnly
          ? () => (
              <HeaderAction
                icon={Trash2}
                label={t('web.preferences.aiContext.delete')}
                onPress={() => setConfirmDelete(true)}
              />
            )
          : undefined,
    });
  }, [navigation, existing, readOnly, initial, t]);

  const keywordCount = keywordsOf(draft.hotwords).length;
  const keywordError = keywordTooLong(draft.hotwords)
    ? t('web.preferences.aiContext.keywordTooLong', {
        max: String(CONTEXT_LIMITS.MAX_HOTWORD_CHARS),
      })
    : tooManyKeywords(draft.hotwords)
      ? t('web.preferences.aiContext.keywordsTooMany', {
          count: String(keywordCount),
          max: String(CONTEXT_LIMITS.MAX_HOTWORDS),
        })
      : null;

  const linkChoices = [
    { id: null, name: t('web.preferences.aiContext.glossaryLinkNone') },
    ...(glossaries.data?.glossaries ?? []).map((g) => ({
      id: g.id as string | null,
      name: g.name,
    })),
  ];

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerClassName="gap-6 px-4 pb-8 pt-4"
      keyboardShouldPersistTaps="handled"
    >
      <TextField
        label={t('web.preferences.aiContext.name')}
        value={draft.name}
        onChangeText={(name) => set({ name })}
        maxLength={CONTEXT_LIMITS.MAX_NAME_CHARS}
        editable={!readOnly}
      />

      <View className="gap-1">
        <TextField
          label={t('web.preferences.aiContext.description')}
          value={draft.topic}
          onChangeText={(topic) => set({ topic })}
          maxLength={CONTEXT_LIMITS.MAX_TOPIC_CHARS}
          multiline
          editable={!readOnly}
        />
        <Text className="text-sm text-prose">{t('web.preferences.aiContext.descriptionHint')}</Text>
      </View>

      <View className="gap-1">
        <TextField
          label={t('web.preferences.aiContext.keywords')}
          value={draft.hotwords}
          onChangeText={(hotwords) => set({ hotwords })}
          multiline
          autoCapitalize="none"
          editable={!readOnly}
        />
        <Text className="text-sm text-prose">{t('web.preferences.aiContext.keywordsHint')}</Text>
        {keywordError ? <InlineNotice tone="error" message={keywordError} /> : null}
      </View>

      <View className="gap-2">
        <Text className="text-sm font-medium">{t('web.preferences.aiContext.register')}</Text>
        <ToggleGroup
          type="single"
          value={draft.style}
          disabled={readOnly}
          accessibilityLabel={t('web.preferences.aiContext.register')}
          onValueChange={(value) => {
            const next = STYLES.find((s) => s === value);
            if (next) set({ style: next });
          }}
        >
          {STYLES.map((style) => (
            <ToggleGroupItem key={style} value={style} accessibilityLabel={t(STYLE_LABEL[style])}>
              <Text>{t(STYLE_LABEL[style])}</Text>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </View>

      <SettingsGroup
        title={t('web.preferences.aiContext.glossaryLink')}
        footer={t('web.preferences.aiContext.glossaryLinkHint')}
      >
        {linkChoices.map((choice, index) => {
          const chosen = choice.id === draft.glossaryId;
          return (
            <Pressable
              key={choice.id ?? 'none'}
              onPress={() => set({ glossaryId: choice.id })}
              disabled={readOnly}
              accessibilityRole="radio"
              accessibilityState={{ checked: chosen, disabled: readOnly }}
              className={cn(
                'min-h-12 flex-row items-center justify-between px-4 active:bg-muted',
                index < linkChoices.length - 1 && 'border-b border-border',
              )}
            >
              <Text className="flex-1 text-base" numberOfLines={1}>
                {choice.name}
              </Text>
              {chosen ? <Icon as={Check} size={18} className="text-foreground" /> : null}
            </Pressable>
          );
        })}
      </SettingsGroup>

      {readOnly ? (
        <InlineNotice message={t('web.preferences.aiContext.viewOnly')} />
      ) : (
        <View className="gap-2">
          {save.isError ? (
            <InlineNotice tone="error" message={t('web.preferences.aiContext.saveFailed')} />
          ) : null}
          <PrimaryButton
            label={
              save.isPending
                ? t('web.preferences.aiContext.saving')
                : t('web.preferences.aiContext.save')
            }
            busy={save.isPending}
            disabled={!canSave(draft)}
            onPress={() => save.mutate()}
          />
        </View>
      )}

      <ConfirmSheet
        visible={confirmDelete}
        title={t('web.preferences.aiContext.delete')}
        message={draft.name}
        confirmLabel={
          remove.isPending
            ? t('web.preferences.aiContext.deleting')
            : t('web.preferences.aiContext.delete')
        }
        cancelLabel={t('web.preferences.aiContext.cancel')}
        busy={remove.isPending}
        error={remove.isError ? t('web.preferences.aiContext.deleteFailed') : null}
        onConfirm={() => remove.mutate()}
        onCancel={() => setConfirmDelete(false)}
      />
    </ScrollView>
  );
}
