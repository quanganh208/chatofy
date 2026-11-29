/**
 * What can be done to a stored conversation — rename, share its transcript, delete it —
 * from wherever it is shown: a long press on its row in History, or the menu on its
 * own page. One hook so both places behave the same.
 *
 * Each action is a sheet, the phone's shape for web's menu and dialogs: a list of
 * actions first, then a rename sheet or a confirm. A refusal stays in the sheet that
 * made it, where pressing again is the retry.
 */

import { useState } from 'react';
import { Pressable, Share } from 'react-native';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Pencil, Share2, Trash2 } from 'lucide-react-native';
import { HISTORY_LIMITS, type ConversationSummary } from '@chatofy/types';
import { deleteConversation, getConversation, renameConversation } from '@/clients/api-client';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { detailTurns, titleOf } from '@/history/history-format';
import { transcriptText } from '@/history/transcript-text';
import { useT } from '@/i18n/locale-provider';
import { BottomSheet } from '@/ui/components/bottom-sheet';
import { ConfirmSheet } from '@/ui/components/confirm-sheet';
import { InlineNotice } from '@/ui/components/inline-notice';
import { PrimaryButton } from '@/ui/components/primary-button';
import { TextField } from '@/ui/components/text-field';
import { useSheetHandoff } from '@/ui/components/use-sheet-handoff';

type Open = 'menu' | 'rename' | 'delete' | null;
type Target = Pick<ConversationSummary, 'conversationId' | 'title' | 'preview'>;

export function useConversationActions(onDeleted?: () => void) {
  const t = useT();
  const queryClient = useQueryClient();
  const [target, setTarget] = useState<Target | null>(null);
  const { open, setOpen, handOff, onDismiss } = useSheetHandoff<NonNullable<Open>>();
  const [draft, setDraft] = useState('');
  const [shareFailed, setShareFailed] = useState(false);

  const close = () => setOpen(null);
  const id = () => {
    if (!target) throw new Error('No conversation is open');
    return target.conversationId;
  };
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['conversations'] });

  const rename = useMutation({
    mutationFn: (title: string) => renameConversation(id(), { title }),
    onSuccess: async () => {
      await refresh();
      await queryClient.invalidateQueries({ queryKey: ['conversation', target?.conversationId] });
      close();
    },
  });

  const remove = useMutation({
    mutationFn: () => deleteConversation(id()),
    onSuccess: async () => {
      await refresh();
      close();
      onDeleted?.();
    },
  });

  const share = useMutation({
    mutationFn: async () => {
      const { conversation } = await getConversation(id());
      const title = (target && titleOf(target)) ?? t('web.history.untitled');
      await Share.share({
        title,
        message: transcriptText(title, detailTurns(conversation.turns), t),
      });
    },
    onSuccess: close,
    onError: () => setShareFailed(true),
  });

  /** Opens the action list for `conversation`. */
  const openFor = (conversation: Target) => {
    setTarget(conversation);
    setShareFailed(false);
    rename.reset();
    remove.reset();
    setOpen('menu');
  };

  const trimmed = draft.trim();
  const tooLong = trimmed.length > HISTORY_LIMITS.MAX_TITLE_CHARS;

  const sheets = (
    <>
      <BottomSheet
        visible={open === 'menu'}
        title={target ? (titleOf(target) ?? t('web.history.untitled')) : ''}
        closeLabel={t('web.history.cancel')}
        onClose={close}
        onDismiss={onDismiss}
      >
        <ActionRow
          icon={Pencil}
          label={t('web.history.rename')}
          onPress={() => {
            setDraft(target?.title ?? '');
            handOff('rename');
          }}
        />
        <ActionRow
          icon={Share2}
          label={t('mobile.history.share')}
          busy={share.isPending}
          onPress={() => share.mutate()}
        />
        {shareFailed ? (
          <InlineNotice tone="error" message={t('mobile.history.shareFailed')} />
        ) : null}
        <ActionRow
          icon={Trash2}
          label={t('web.history.deleteChoice')}
          destructive
          onPress={() => handOff('delete')}
        />
      </BottomSheet>

      <BottomSheet
        visible={open === 'rename'}
        title={t('web.history.renameTitle')}
        closeLabel={t('web.history.cancel')}
        onClose={close}
      >
        <TextField
          label={t('web.history.renameLabel')}
          value={draft}
          onChangeText={setDraft}
          autoFocus
          maxLength={HISTORY_LIMITS.MAX_TITLE_CHARS + 20}
          returnKeyType="done"
          onSubmitEditing={() => trimmed && !tooLong && rename.mutate(trimmed)}
        />
        <Text className="text-sm text-muted-foreground">
          {trimmed.length === 0
            ? t('web.history.renameEmpty')
            : tooLong
              ? t('web.history.renameTooLong', { max: String(HISTORY_LIMITS.MAX_TITLE_CHARS) })
              : t('web.history.renameHint', { max: String(HISTORY_LIMITS.MAX_TITLE_CHARS) })}
        </Text>
        {rename.isError ? (
          <InlineNotice tone="error" message={t('web.history.renameFailed')} />
        ) : null}
        <PrimaryButton
          label={rename.isPending ? t('web.history.renameSaving') : t('web.history.renameSave')}
          busy={rename.isPending}
          disabled={trimmed.length === 0 || tooLong}
          onPress={() => rename.mutate(trimmed)}
        />
      </BottomSheet>

      <ConfirmSheet
        visible={open === 'delete'}
        title={t('web.history.delete')}
        message={t('web.history.deleteConfirm')}
        confirmLabel={t('web.history.delete')}
        cancelLabel={t('web.history.cancel')}
        busy={remove.isPending}
        error={remove.isError ? t('web.history.deleteFailed') : null}
        onConfirm={() => remove.mutate()}
        onCancel={close}
      />
    </>
  );

  return { openFor, sheets };
}

function ActionRow({
  icon,
  label,
  onPress,
  destructive = false,
  busy = false,
}: {
  icon: typeof Pencil;
  label: string;
  onPress: () => void;
  destructive?: boolean;
  busy?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      accessibilityRole="button"
      accessibilityState={{ busy }}
      className="min-h-14 flex-row items-center gap-4 rounded-md px-2 active:bg-muted"
    >
      <Icon as={icon} className={destructive ? 'text-live' : 'text-foreground'} />
      <Text className={destructive ? 'text-base text-live' : 'text-base'}>{label}</Text>
    </Pressable>
  );
}
