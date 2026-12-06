/**
 * Adding or editing one glossary term: what is said, how it should come out, in which
 * language, and an optional note — web's term dialog, as a sheet. Editing saves the
 * new term first and then removes the old one, as web does, so a failure halfway
 * never loses the term: at worst both are listed, the sheet says so, and Try again
 * removes the old one.
 *
 * Delete hands over to the screen's confirm, as web's per-term delete asks first;
 * a saved term is said on the glossary's page once the sheet has closed.
 */

import { useState } from 'react';
import { View } from 'react-native';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  GLOSSARY_LIMITS,
  LANGUAGE_CODES,
  type Glossary,
  type GlossaryItem,
  type LanguageCode,
} from '@chatofy/types';
import { addGlossaryItem, deleteGlossaryItem } from '@/clients/api-client';
import { Text } from '@/components/ui/text';
import { useT } from '@/i18n/locale-provider';
import { BottomSheet } from '@/ui/components/bottom-sheet';
import { GhostButton } from '@/ui/components/ghost-button';
import { InlineNotice } from '@/ui/components/inline-notice';
import { PrimaryButton } from '@/ui/components/primary-button';
import { TextField } from '@/ui/components/text-field';
import { useWorkspace } from '@/teams/workspace-provider';
import { glossaryKey } from '@/teams/library-keys';
import { LanguageChoiceField } from './language-choice-field';

export const termsQueryKey = (glossaryId: string) => ['glossaries', glossaryId, 'items'] as const;

interface TermSheetProps {
  glossary: Glossary;
  /** The term being edited; absent when adding. */
  editing: GlossaryItem | null;
  visible: boolean;
  onClose: () => void;
  /** iOS: the sheet has finished sliding away (see `useSheetHandoff`). */
  onDismiss?: () => void;
  /** A term was stored; `message` is what to say on the page. */
  onSaved: (message: string) => void;
  /** Delete was pressed on the term being edited: the page asks first. */
  onDelete: (item: GlossaryItem) => void;
}

export function TermSheet({ visible, onClose, onDismiss, editing, ...rest }: TermSheetProps) {
  const t = useT();
  return (
    <BottomSheet
      visible={visible}
      title={editing ? t('web.glossary.editTermTitle') : t('web.glossary.addTerm')}
      closeLabel={t('web.glossary.cancel')}
      onClose={onClose}
      onDismiss={onDismiss}
    >
      {/* Mounted per opening, so the fields start from the term (or empty) each time. */}
      {visible ? <TermForm editing={editing} onClose={onClose} {...rest} /> : null}
    </BottomSheet>
  );
}

function TermForm({
  glossary,
  editing,
  onClose,
  onSaved,
  onDelete,
}: Omit<TermSheetProps, 'visible' | 'onDismiss'>) {
  const t = useT();
  const queryClient = useQueryClient();
  const { teamId } = useWorkspace();
  const [original, setOriginal] = useState(editing?.original ?? '');
  const [translation, setTranslation] = useState(editing?.translation ?? '');
  const [notes, setNotes] = useState(editing?.notes ?? '');
  const [targetLang, setTargetLang] = useState<LanguageCode>(
    () => editing?.targetLang ?? LANGUAGE_CODES[0],
  );
  const [oldKept, setOldKept] = useState(false);
  // One id per form, so pressing Save again after a lost answer lands once.
  const [clientId] = useState(() => globalThis.crypto.randomUUID());

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: termsQueryKey(glossary.id) });
    await queryClient.invalidateQueries({ queryKey: glossaryKey(teamId), exact: true });
  };

  const removeOld = useMutation({
    mutationFn: () => {
      if (!editing) throw new Error('Nothing to replace');
      return deleteGlossaryItem(glossary.id, editing.id, teamId);
    },
    onSuccess: async () => {
      await refresh();
      onSaved(t('web.glossary.termUpdated', { term: original.trim() }));
      onClose();
    },
  });

  const save = useMutation({
    mutationFn: async () => {
      await addGlossaryItem(
        glossary.id,
        {
          clientId,
          original: original.trim(),
          translation: translation.trim(),
          targetLang,
          notes: notes.trim() || null,
        },
        teamId,
      );
      if (editing) {
        try {
          await deleteGlossaryItem(glossary.id, editing.id, teamId);
        } catch {
          return 'old-kept' as const;
        }
      }
      return 'saved' as const;
    },
    onSuccess: async (outcome) => {
      await refresh();
      if (outcome === 'old-kept') {
        setOldKept(true);
        return;
      }
      const term = original.trim();
      onSaved(
        editing ? t('web.glossary.termUpdated', { term }) : t('web.glossary.termAdded', { term }),
      );
      onClose();
    },
  });

  const ready = original.trim().length > 0 && translation.trim().length > 0;
  const busy = save.isPending || removeOld.isPending;

  return (
    <>
      <Text className="text-base text-prose">{t('web.glossary.termDescription')}</Text>
      <TextField
        label={t('web.glossary.originalLabel')}
        value={original}
        onChangeText={setOriginal}
        maxLength={GLOSSARY_LIMITS.MAX_ITEM_ORIGINAL_CHARS}
        autoFocus={!editing}
      />
      <TextField
        label={t('web.glossary.translationLabel')}
        value={translation}
        onChangeText={setTranslation}
        maxLength={GLOSSARY_LIMITS.MAX_ITEM_TRANSLATION_CHARS}
      />
      <LanguageChoiceField
        label={t('web.glossary.targetLangLabel')}
        value={targetLang}
        onChange={setTargetLang}
      />
      <TextField
        label={t('web.glossary.notesLabel')}
        value={notes}
        onChangeText={setNotes}
        placeholder={t('web.glossary.notesPlaceholder')}
        maxLength={GLOSSARY_LIMITS.MAX_ITEM_NOTES_CHARS}
        multiline
      />
      {save.isError ? (
        <InlineNotice
          tone="error"
          message={editing ? t('web.glossary.updateTermFailed') : t('web.glossary.addTermFailed')}
        />
      ) : null}
      {oldKept ? (
        <View className="gap-2">
          <InlineNotice
            tone="error"
            message={t('web.glossary.oldTermKept', { term: editing?.original ?? original.trim() })}
          />
          <GhostButton
            label={t('web.error.retry')}
            disabled={removeOld.isPending}
            onPress={() => removeOld.mutate()}
          />
        </View>
      ) : null}
      <View className="gap-2">
        <PrimaryButton
          label={
            save.isPending
              ? editing
                ? t('web.glossary.saving')
                : t('web.glossary.adding')
              : editing
                ? t('web.glossary.save')
                : t('web.glossary.addTerm')
          }
          busy={save.isPending}
          disabled={!ready || busy || oldKept}
          onPress={() => save.mutate()}
        />
        {editing ? (
          <GhostButton
            destructive
            label={t('web.glossary.delete')}
            disabled={busy}
            onPress={() => onDelete(editing)}
          />
        ) : null}
      </View>
    </>
  );
}
