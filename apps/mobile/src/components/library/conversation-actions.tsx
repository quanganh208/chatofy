/**
 * What can be done to a stored conversation, from wherever it is shown: the `⋯` on
 * its History row (or a long press), or the `⋯` on its own page. One hook, so both
 * places offer the same actions and confirm the same way — web's
 * `ConversationActions`, which also sits behind both its row and its topbar.
 *
 * The phone's shape for web's menus and dialogs is a sheet: the action list (Rename,
 * Copy transcript, Download transcript ▸, Download recording, Share, Delete…), then
 * the download formats, the rename sheet or the delete confirm. A copy's or a
 * download's outcome is a line in the open sheet; a rename's and a delete's are the
 * host screen's `notice`, since their sheet has closed by then.
 */

import { useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AudioLines, Copy, Download, Pencil, Share2, Trash2 } from 'lucide-react-native';
import type { Conversation, ConversationSummary, MinutesContent } from '@chatofy/types';
import { deleteConversation, renameConversation } from '@/clients/api-client';
import { forgetRecording } from '@/history/conversation-files';
import { conversationKey } from '@/history/conversation-queries';
import { titleOf } from '@/history/history-format';
import { useT } from '@/i18n/locale-provider';
import { BottomSheet } from '@/ui/components/bottom-sheet';
import { ConfirmSheet } from '@/ui/components/confirm-sheet';
import { InlineNotice } from '@/ui/components/inline-notice';
import { useSheetHandoff } from '@/ui/components/use-sheet-handoff';
import { ActionRow } from './action-row';
import { ConversationRenameSheet } from './conversation-rename-sheet';
import { useConversationFileActions, type TranscriptFormat } from './use-conversation-file-actions';

type Sheet = 'menu' | 'download' | 'rename' | 'delete';

interface ConversationActionsOptions {
  /** The full conversation when the host already has it: the open page. */
  loaded?: Conversation;
  /** The minutes the host holds; `undefined` reads them for a `.md` on demand. */
  minutes?: MinutesContent | null;
  /** Called after a delete; the host leaves the page, or stays on the list. */
  onDeleted?: (name: string) => void;
  /** Called after a rename was stored, with the sentence to show. */
  onRenamed?: (message: string) => void;
}

export function useConversationActions(options: ConversationActionsOptions = {}) {
  const t = useT();
  const queryClient = useQueryClient();
  const [target, setTarget] = useState<ConversationSummary | null>(null);
  const { open, setOpen, handOff, onDismiss } = useSheetHandoff<Sheet>();
  const [srtBlocked, setSrtBlocked] = useState(false);
  const files = useConversationFileActions({ loaded: options.loaded, minutes: options.minutes });

  const close = () => setOpen(null);
  // Bumped per opening, so an action that finishes late closes only its own sheets,
  // not a menu opened since for another conversation.
  const openingRef = useRef(0);
  const closeWhenDone = (work: Promise<boolean>) => {
    const opening = openingRef.current;
    void work.then((ok) => {
      if (ok && openingRef.current === opening) close();
    });
  };
  const name = target ? (titleOf(target) ?? t('web.history.untitled')) : '';
  const id = () => {
    if (!target) throw new Error('No conversation is open');
    return target.conversationId;
  };

  const rename = useMutation({
    mutationFn: (title: string) => renameConversation(id(), { title }),
    onSuccess: async () => {
      close();
      options.onRenamed?.(t('web.history.renamed'));
      await queryClient.invalidateQueries({ queryKey: ['conversations'] });
      if (target)
        await queryClient.invalidateQueries({ queryKey: conversationKey(target.conversationId) });
    },
  });

  const remove = useMutation({
    mutationFn: () => deleteConversation(id()),
    onSuccess: async () => {
      const deleted = id();
      close();
      forgetRecording(deleted);
      queryClient.removeQueries({ queryKey: conversationKey(deleted) });
      options.onDeleted?.(name);
      await queryClient.invalidateQueries({ queryKey: ['conversations'] });
    },
  });

  /** Opens the action list for `conversation`. */
  const openFor = (conversation: ConversationSummary) => {
    openingRef.current += 1;
    setTarget(conversation);
    files.clearStatus();
    rename.reset();
    remove.reset();
    setOpen('menu');
  };

  const fileStatus = files.status ? (
    <InlineNotice tone={files.status.tone} message={files.status.message} />
  ) : null;

  const downloadAs = (format: TranscriptFormat) => {
    if (!target) return;
    closeWhenDone(files.download(target, format));
  };

  const sheets = (
    <>
      <BottomSheet
        visible={open === 'menu'}
        title={name}
        closeLabel={t('web.history.cancel')}
        onClose={close}
        onDismiss={onDismiss}
      >
        <ActionRow
          icon={Pencil}
          label={t('web.history.rename')}
          onPress={() => handOff('rename')}
        />
        <ActionRow
          icon={Copy}
          label={t('web.history.copyTranscript')}
          disabled={files.busy}
          onPress={() => target && void files.copy(target)}
        />
        <ActionRow
          icon={Download}
          label={t('web.history.downloadTranscript')}
          disabled={files.busy}
          onPress={() => {
            if (!target) return;
            setSrtBlocked(files.srtBlocked(target));
            files.clearStatus();
            handOff('download');
          }}
        />
        {target?.hasRecording ? (
          <ActionRow
            icon={AudioLines}
            label={t('web.history.downloadRecording')}
            disabled={files.busy}
            onPress={() => target && closeWhenDone(files.downloadRecording(target))}
          />
        ) : null}
        <ActionRow
          icon={Share2}
          label={t('mobile.history.share')}
          disabled={files.busy}
          onPress={() => target && closeWhenDone(files.share(target))}
        />
        {fileStatus}
        {/* Not while a copy or download is fetching this conversation: the file
            would land for one that had just been deleted. */}
        <ActionRow
          icon={Trash2}
          label={t('web.history.deleteChoice')}
          destructive
          disabled={files.busy}
          onPress={() => handOff('delete')}
        />
      </BottomSheet>

      <BottomSheet
        visible={open === 'download'}
        title={t('web.history.downloadTranscript')}
        closeLabel={t('web.history.cancel')}
        onClose={close}
        onDismiss={onDismiss}
      >
        <ActionRow
          label={t('web.history.downloadText')}
          disabled={files.busy}
          onPress={() => downloadAs('txt')}
        />
        <ActionRow
          label={t('web.history.downloadMarkdown')}
          hint={target?.hasMinutes ? t('web.history.downloadMarkdownMinutes') : undefined}
          disabled={files.busy}
          onPress={() => downloadAs('md')}
        />
        <ActionRow
          label={t('web.history.downloadSubtitles')}
          hint={srtBlocked ? t('web.history.subtitlesNeedTimes') : undefined}
          disabled={files.busy || srtBlocked}
          onPress={() => downloadAs('srt')}
        />
        {fileStatus}
      </BottomSheet>

      <ConversationRenameSheet
        visible={open === 'rename'}
        title={target?.title ?? null}
        saving={rename.isPending}
        failed={rename.isError}
        onSave={(title) => rename.mutate(title)}
        onClose={close}
        onDismiss={onDismiss}
      />

      <ConfirmSheet
        visible={open === 'delete'}
        title={t('web.chrome.confirmTitleNamed', { action: t('web.history.delete'), name })}
        message={t('web.history.deleteConfirm')}
        confirmLabel={remove.isPending ? t('web.history.deleting') : t('web.history.delete')}
        cancelLabel={t('web.history.cancel')}
        busy={remove.isPending}
        error={remove.isError ? t('web.history.deleteFailed') : null}
        onConfirm={() => remove.mutate()}
        onCancel={close}
        onDismiss={onDismiss}
      />
    </>
  );

  return { openFor, sheets };
}
