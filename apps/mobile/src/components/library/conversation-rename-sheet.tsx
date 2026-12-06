/**
 * Rename, as a sheet: one field, then Save. Web's rename dialog — the text selected
 * on arrival so typing replaces it, and the request schema itself deciding what is
 * refused, so "empty once trimmed" and "over 120" are said by exactly the API's rule,
 * on Save, under the field. A refusal from the server is said there too, and the
 * sheet stays open with what was typed.
 *
 * Save is outline, as on web: a rename is not the screen's action — on a
 * conversation's Minutes pane that is Generate.
 */

import { useState } from 'react';
import { HISTORY_LIMITS, renameConversationRequestSchema } from '@chatofy/types';
import { Text } from '@/components/ui/text';
import { useT } from '@/i18n/locale-provider';
import { BottomSheet } from '@/ui/components/bottom-sheet';
import { GhostButton } from '@/ui/components/ghost-button';
import { InlineNotice } from '@/ui/components/inline-notice';
import { TextField } from '@/ui/components/text-field';

const MAX = HISTORY_LIMITS.MAX_TITLE_CHARS;

interface ConversationRenameSheetProps {
  visible: boolean;
  /** The stored title; null for an untitled conversation, which starts empty. */
  title: string | null;
  saving: boolean;
  /** The server refused the last Save. */
  failed: boolean;
  onSave: (title: string) => void;
  onClose: () => void;
  onDismiss?: () => void;
}

export function ConversationRenameSheet({ visible, ...form }: ConversationRenameSheetProps) {
  const t = useT();
  return (
    <BottomSheet
      visible={visible}
      title={t('web.history.renameTitle')}
      closeLabel={t('web.history.cancel')}
      onClose={form.onClose}
      onDismiss={form.onDismiss}
    >
      {/* Mounted per opening, so the field starts from the stored title each time. */}
      {visible ? <RenameForm {...form} /> : null}
    </BottomSheet>
  );
}

function RenameForm({
  title,
  saving,
  failed,
  onSave,
}: Omit<ConversationRenameSheetProps, 'visible' | 'onClose' | 'onDismiss'>) {
  const t = useT();
  const [value, setValue] = useState(title ?? '');
  const [problem, setProblem] = useState<string | null>(null);

  const save = () => {
    if (saving) return;
    const parsed = renameConversationRequestSchema.safeParse({ title: value });
    if (!parsed.success) {
      setProblem(
        value.trim() === ''
          ? t('web.history.renameEmpty')
          : t('web.history.renameTooLong', { max: MAX }),
      );
      return;
    }
    setProblem(null);
    onSave(parsed.data.title);
  };

  return (
    <>
      <TextField
        label={t('web.history.renameLabel')}
        value={value}
        onChangeText={(next) => {
          setValue(next);
          if (problem) setProblem(null);
        }}
        autoFocus
        selectTextOnFocus
        editable={!saving}
        returnKeyType="done"
        onSubmitEditing={save}
      />
      {problem ? <InlineNotice tone="error" message={problem} /> : null}
      <Text className="text-sm text-muted-foreground">
        {t('web.history.renameHint', { max: MAX })}
      </Text>
      {failed && !problem ? (
        <InlineNotice tone="error" message={t('web.history.renameFailed')} />
      ) : null}
      <GhostButton
        label={saving ? t('web.history.renameSaving') : t('web.history.renameSave')}
        disabled={saving}
        onPress={save}
      />
    </>
  );
}
