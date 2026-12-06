/**
 * New glossary, as a sheet: a name, an optional description and the language its
 * originals are spoken in — the registry's first language until another is chosen, as
 * web's dialog starts. On success it opens the new glossary, where terms are added
 * next — the order web's dialog promises — and that page says it was created.
 */

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { GLOSSARY_LIMITS, LANGUAGE_CODES, type Glossary, type LanguageCode } from '@chatofy/types';
import { saveGlossary } from '@/clients/api-client';
import { Text } from '@/components/ui/text';
import { useT } from '@/i18n/locale-provider';
import { BottomSheet } from '@/ui/components/bottom-sheet';
import { InlineNotice } from '@/ui/components/inline-notice';
import { PrimaryButton } from '@/ui/components/primary-button';
import { TextField } from '@/ui/components/text-field';
import { LanguageChoiceField } from './language-choice-field';
import { useWorkspace } from '@/teams/workspace-provider';
import { glossaryKey } from '@/teams/library-keys';

interface CreateGlossarySheetProps {
  visible: boolean;
  onClose: () => void;
  onCreated: (glossary: Glossary) => void;
}

export function CreateGlossarySheet({ visible, onClose, onCreated }: CreateGlossarySheetProps) {
  const t = useT();
  const queryClient = useQueryClient();
  const { teamId } = useWorkspace();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [sourceLang, setSourceLang] = useState<LanguageCode>(LANGUAGE_CODES[0]);
  // One id per glossary being made: Create pressed again after a lost answer writes the
  // same glossary again (the save is a PUT by id) instead of a second one.
  const [glossaryId, setGlossaryId] = useState(() => globalThis.crypto.randomUUID());

  const create = useMutation({
    mutationFn: () =>
      saveGlossary(
        glossaryId,
        {
          name: name.trim(),
          description: description.trim() || null,
          sourceLang,
        },
        teamId,
      ),
    onSuccess: async ({ glossary }) => {
      await queryClient.invalidateQueries({ queryKey: glossaryKey(teamId) });
      setName('');
      setDescription('');
      setSourceLang(LANGUAGE_CODES[0]);
      setGlossaryId(globalThis.crypto.randomUUID());
      onCreated(glossary);
    },
  });

  const close = () => {
    create.reset();
    onClose();
  };

  return (
    <BottomSheet
      visible={visible}
      title={t('web.glossary.createTitle')}
      closeLabel={t('web.glossary.cancel')}
      onClose={close}
    >
      <Text className="text-base text-prose">{t('web.glossary.createDescription')}</Text>
      <TextField
        label={t('web.glossary.nameLabel')}
        value={name}
        onChangeText={setName}
        maxLength={GLOSSARY_LIMITS.MAX_NAME_CHARS}
        autoFocus
      />
      <TextField
        label={t('web.glossary.descriptionLabel')}
        value={description}
        onChangeText={setDescription}
        maxLength={GLOSSARY_LIMITS.MAX_DESCRIPTION_CHARS}
        multiline
      />
      <LanguageChoiceField
        label={t('web.glossary.sourceLangLabel')}
        value={sourceLang}
        onChange={setSourceLang}
      />
      {create.isError ? (
        <InlineNotice tone="error" message={t('web.glossary.createFailed')} />
      ) : null}
      <PrimaryButton
        label={create.isPending ? t('web.glossary.creating') : t('web.glossary.create')}
        busy={create.isPending}
        disabled={name.trim().length === 0}
        onPress={() => create.mutate()}
      />
    </BottomSheet>
  );
}
