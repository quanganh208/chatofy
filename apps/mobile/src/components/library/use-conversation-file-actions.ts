/**
 * Copy and the downloads for one conversation, from wherever its actions are — a
 * History row or its own page. Web's `useConversationFileActions`, in the phone's
 * shape: a file goes to the share sheet instead of the browser's downloads, and the
 * outcome is a line in the open sheet instead of a toast.
 *
 * A row holds only the summary, so the full conversation is fetched when an action
 * is chosen — through the same query the page uses, so a second action, or opening
 * the page, costs nothing. One action at a time: `busy` turns the others off.
 */

import { useEffect, useRef, useState } from 'react';
import { Share } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import type { Conversation, ConversationSummary, MinutesContent } from '@chatofy/types';
import { useLocale, useT } from '@/i18n/locale-provider';
import { copyText } from '@/native/optional-native';
import {
  canExportSrt,
  transcriptMarkdown,
  transcriptSrt,
  transcriptText,
} from '@/history/conversation-export';
import { exportFilename, exportStem } from '@/history/conversation-export-filename';
import { shareRecording, shareTextFile } from '@/history/conversation-files';
import {
  conversationKey,
  conversationMinutesKey,
  fetchConversation,
  fetchMinutesOrNull,
} from '@/history/conversation-queries';
import { titleOf } from '@/history/history-format';

export type TranscriptFormat = 'txt' | 'md' | 'srt';

/** A line under the actions: what is happening, what happened, or what failed. */
export interface FileStatus {
  tone: 'info' | 'error';
  message: string;
}

/** A failure a second try cannot fix, said as it is. */
class Unfixable extends Error {}

interface FileActionsInput {
  /** The full conversation when the caller already has it: the open page. */
  loaded?: Conversation;
  /** The minutes the caller already holds; `undefined` reads them on demand. */
  minutes?: MinutesContent | null;
}

export function useConversationFileActions({ loaded, minutes }: FileActionsInput) {
  const t = useT();
  const { locale } = useLocale();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<FileStatus | null>(null);
  // Two presses inside one render would both read `busy` as false.
  const runningRef = useRef(false);
  // Aborted when the host screen goes, so no share sheet opens over a screen left.
  const leftRef = useRef<AbortController | null>(null);
  useEffect(() => {
    const left = new AbortController();
    leftRef.current = left;
    return () => left.abort();
  }, []);

  const known = (summary: ConversationSummary): Conversation | undefined =>
    loaded?.conversationId === summary.conversationId
      ? loaded
      : queryClient.getQueryData<{ conversation: Conversation }>(
          conversationKey(summary.conversationId),
        )?.conversation;

  /** The full conversation, under the summary's title: a rename reaches the summary first. */
  const full = async (summary: ConversationSummary): Promise<Conversation> => {
    const found =
      known(summary) ??
      (
        await queryClient.fetchQuery({
          queryKey: conversationKey(summary.conversationId),
          queryFn: () => fetchConversation(summary.conversationId),
        })
      ).conversation;
    return { ...found, title: summary.title };
  };

  /** Runs one action; `done` is what to say when it worked, or null to say nothing. */
  const run = async (
    summary: ConversationSummary,
    work: () => Promise<string | null>,
    failure: string,
    pending: string | null,
  ): Promise<boolean> => {
    if (runningRef.current) return false;
    runningRef.current = true;
    setBusy(true);
    setStatus(known(summary) || pending === null ? null : { tone: 'info', message: pending });
    try {
      const done = await work();
      setStatus(done === null ? null : { tone: 'info', message: done });
      return true;
    } catch (error) {
      if (leftRef.current?.signal.aborted) return false;
      setStatus({ tone: 'error', message: error instanceof Unfixable ? error.message : failure });
      return false;
    } finally {
      runningRef.current = false;
      setBusy(false);
    }
  };

  const copy = (summary: ConversationSummary) =>
    run(
      summary,
      async () => {
        const copied = await copyText(transcriptText(await full(summary), t, locale));
        if (!copied) throw new Error('The clipboard refused');
        return t('web.history.transcriptCopied');
      },
      t('web.history.copyFailed'),
      t('web.history.copying'),
    );

  // The share sheet says where the file went, so success adds no line of its own.
  const download = (summary: ConversationSummary, format: TranscriptFormat) =>
    run(
      summary,
      async () => {
        const source = await full(summary);
        const dialogTitle = t('web.history.downloadTranscript');
        if (format === 'srt') {
          if (!canExportSrt(source)) throw new Unfixable(t('web.history.subtitlesNeedTimes'));
          await shareTextFile(exportFilename(source, 'srt'), transcriptSrt(source), {
            bom: true,
            dialogTitle,
          });
          return null;
        }
        if (format === 'md') {
          const held =
            minutes !== undefined
              ? minutes
              : summary.hasMinutes
                ? await queryClient.fetchQuery({
                    queryKey: conversationMinutesKey(summary.conversationId),
                    queryFn: () => fetchMinutesOrNull(summary.conversationId),
                  })
                : null;
          await shareTextFile(
            exportFilename(source, 'md'),
            transcriptMarkdown(source, t, locale, held),
            { bom: false, dialogTitle },
          );
          return null;
        }
        await shareTextFile(exportFilename(source, 'txt'), transcriptText(source, t, locale), {
          bom: true,
          dialogTitle,
        });
        return null;
      },
      t('web.history.downloadFailed'),
      t('web.history.preparingDownload'),
    );

  const downloadRecording = (summary: ConversationSummary) =>
    run(
      summary,
      async () => {
        // The recording is fetched unless played before, so it always says it is on its way.
        setStatus({ tone: 'info', message: t('web.history.preparingDownload') });
        await shareRecording(
          summary.conversationId,
          exportStem(summary),
          t('web.history.downloadRecording'),
          leftRef.current?.signal,
        );
        return null;
      },
      t('web.history.downloadFailed'),
      t('web.history.preparingDownload'),
    );

  /** The transcript as text into the system share sheet: the phone's own extra. */
  const share = (summary: ConversationSummary) =>
    run(
      summary,
      async () => {
        const source = await full(summary);
        await Share.share({
          title: titleOf(summary) ?? t('web.history.untitled'),
          message: transcriptText(source, t, locale),
        });
        return null;
      },
      t('mobile.history.shareFailed'),
      // Not a download: the sheet's actions are already off while it is fetched.
      null,
    );

  /** Whether subtitles are known to be impossible before anything is fetched. */
  const srtBlocked = (summary: ConversationSummary): boolean => {
    const held = known(summary);
    return held ? !canExportSrt(held) : false;
  };

  return {
    busy,
    status,
    clearStatus: () => setStatus(null),
    copy,
    download,
    downloadRecording,
    share,
    srtBlocked,
  };
}
