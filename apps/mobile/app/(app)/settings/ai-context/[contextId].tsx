/**
 * One AI Context, written or edited: its name, what conversations under it are
 * about, the names and terms to expect (one per line), a glossary whose terms guide
 * the translation, and the tone. `new` as the id starts an empty draft.
 *
 * Save is the screen's one action, beside Cancel, as web's editor footer. A failed
 * save keeps the draft — what was typed is the expensive part — and leaving with
 * unsaved words is refused with web's "save or cancel first", Cancel being the way
 * to drop them. A new context cannot be saved at the library's ceiling. Delete sits
 * in the header, behind a confirm. A team context the reader cannot edit opens
 * read-only. Saving or deleting goes back to the list, which says so.
 */

import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { AccessibilityInfo, Pressable, ScrollView, View } from 'react-native';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { usePreventRemove } from 'expo-router/react-navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Trash2 } from 'lucide-react-native';
import { CONTEXT_LIMITS, TEAM_LIMITS } from '@chatofy/types';
import { contextOutcome } from '@/ai-context/context-outcome-notice';
import {
  canSave,
  draftChanged,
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
import { impactTick } from '@/native/optional-native';
import { ConfirmSheet } from '@/ui/components/confirm-sheet';
import { GhostButton } from '@/ui/components/ghost-button';
import { InlineNotice } from '@/ui/components/inline-notice';
import { LoadState } from '@/ui/components/load-state';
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
  const { teamId, team } = useWorkspace();
  const contexts = useQuery({
    queryKey: contextKey(teamId),
    queryFn: () => listTranslationContexts(teamId),
  });
  const stored = contexts.data?.contexts.find((c) => c.id === contextId) ?? null;
  // Web's `atLimitForNew`: the library is full, so only an edit can be saved.
  const atLimit =
    (contexts.data?.contexts.length ?? 0) >=
    (team ? TEAM_LIMITS.MAX_CONTEXTS_PER_TEAM : CONTEXT_LIMITS.MAX_CONTEXTS_PER_OWNER);

  if (contextId !== 'new' && !stored) {
    // Loaded without it: the moment between a delete and the screen leaving, which
    // must not navigate on its own, or Back after the delete would pop one too many.
    if (contexts.isSuccess) return <View className="flex-1 bg-background" />;
    return (
      <LoadState
        failed={contexts.isError}
        message={t('web.preferences.aiContext.loadFailed')}
        retryLabel={t('web.history.retry')}
        onRetry={() => void contexts.refetch()}
      />
    );
  }
  // Keyed, so the form starts from the stored context once it has loaded.
  return (
    <Editor
      key={stored?.id ?? 'new'}
      initial={stored ? draftOf(stored) : null}
      existing={stored !== null}
      readOnly={stored ? !canEditRow(stored) : false}
      atLimitForNew={stored === null && atLimit}
    />
  );
}

function Editor({
  initial,
  existing,
  readOnly,
  atLimitForNew,
}: {
  /** The stored context's draft; null starts a new one with a fresh id. */
  initial: ContextDraft | null;
  existing: boolean;
  readOnly: boolean;
  atLimitForNew: boolean;
}) {
  const t = useT();
  const router = useRouter();
  const navigation = useNavigation();
  const queryClient = useQueryClient();
  const { teamId } = useWorkspace();
  const [opened] = useState(() => initial ?? emptyDraft(globalThis.crypto.randomUUID()));
  const [draft, setDraft] = useState(opened);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [blockedLeave, setBlockedLeave] = useState(false);
  // Set once the reader has chosen how to leave (saved, deleted, cancelled). State,
  // not a ref: the guard below must be released by a render before Back is sent, so
  // Save and Delete send it after their refresh, and Cancel from an effect.
  const [released, setReleased] = useState(false);
  const [cancelled, setCancelled] = useState(false);
  useEffect(() => {
    if (cancelled) router.back();
  }, [cancelled, router]);
  const glossaries = useQuery({
    queryKey: glossaryKey(teamId),
    queryFn: () => listGlossaries(teamId),
  });
  const set = (patch: Partial<ContextDraft>) => {
    setBlockedLeave(false);
    setDraft((d) => ({ ...d, ...patch }));
  };

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: contextKey(teamId) });
    await queryClient.invalidateQueries({ queryKey: availableContextsKey });
  };

  const cancel = () => {
    setReleased(true);
    setCancelled(true);
  };

  const save = useMutation({
    mutationFn: () => saveTranslationContext(draft.id, requestOf(draft), teamId),
    onSuccess: async () => {
      setReleased(true);
      await refresh();
      contextOutcome.announce({ kind: 'saved', name: draft.name.trim() });
      router.back();
    },
  });

  const remove = useMutation({
    mutationFn: () => deleteTranslationContext(draft.id, teamId),
    onSuccess: async () => {
      setReleased(true);
      await refresh();
      setConfirmDelete(false);
      contextOutcome.announce({ kind: 'deleted', name: draft.name });
      router.back();
    },
  });

  // Web refuses to close Settings over an unsaved draft; Back here is refused the same
  // way, and Save or Cancel is the way on.
  const unsaved = !readOnly && draftChanged(opened, draft);
  // The refusal must be seen wherever the reader is in the form, as web's toast is:
  // the notice sits at the top, the form scrolls to it, a screen reader hears it, and
  // the phone ticks.
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  usePreventRemove(unsaved && !released, () => {
    setBlockedLeave(true);
    scrollRef.current?.scrollTo({ y: 0, animated: true });
    AccessibilityInfo.announceForAccessibility(t('web.settings.unsavedDraft'));
    impactTick();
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

  const available = glossaries.data?.glossaries ?? [];
  // The count follows the name, as web's picker shows it.
  const linkChoices = [
    { id: null, name: t('web.preferences.aiContext.glossaryLinkNone') },
    ...available.map((g) => ({
      id: g.id as string | null,
      name: g.itemCount > 0 ? `${g.name} (${g.itemCount})` : g.name,
    })),
  ];

  return (
    <ScrollView
      ref={scrollRef}
      contentInsetAdjustmentBehavior="automatic"
      className="flex-1 bg-background"
      contentContainerClassName="gap-6 px-4 pb-8 pt-4"
      keyboardShouldPersistTaps="handled"
    >
      {blockedLeave ? <InlineNotice tone="error" message={t('web.settings.unsavedDraft')} /> : null}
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

      {/* As on web, offered only once there is a glossary to link. */}
      {available.length > 0 ? (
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
      ) : null}

      {readOnly ? (
        <InlineNotice message={t('web.preferences.aiContext.viewOnly')} />
      ) : (
        <View className="gap-2">
          {save.isError ? (
            <InlineNotice tone="error" message={t('web.preferences.aiContext.saveFailed')} />
          ) : null}
          {atLimitForNew ? (
            <Text className="text-sm text-prose">
              {t('web.preferences.aiContext.limitReached')}
            </Text>
          ) : null}
          <PrimaryButton
            label={
              save.isPending
                ? t('web.preferences.aiContext.saving')
                : t('web.preferences.aiContext.save')
            }
            busy={save.isPending}
            disabled={!canSave(draft) || atLimitForNew}
            onPress={() => save.mutate()}
          />
          <GhostButton
            label={t('web.preferences.aiContext.cancel')}
            disabled={save.isPending}
            onPress={cancel}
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
