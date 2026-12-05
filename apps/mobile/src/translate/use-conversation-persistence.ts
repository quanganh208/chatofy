/**
 * Keeping a finished conversation: its transcript saved to History, then its
 * recording uploaded beside it. The recording's offset from the conversation's start
 * is the same number in both, so block times line up with the audio.
 */

import type { LanguageCode } from '@chatofy/types';
import { HISTORY_LIMITS } from '@chatofy/types';
import { recordingOffsetMs } from './elapsed-time';
import { useConversationAudioUpload } from './use-conversation-audio-upload';
import { useSaveConversation } from './use-save-conversation';
import type { UseTranslateConversation } from './use-translate-conversation';

export function useConversationPersistence(
  conversation: UseTranslateConversation,
  running: boolean,
  titleLanguage: LanguageCode,
) {
  const { status, identity } = conversation;
  const audioOffsetMs = recordingOffsetMs(
    conversation.recordingStartedAtMs,
    identity?.startedAt ?? null,
    HISTORY_LIMITS.MAX_DURATION_MS,
  );
  const save = useSaveConversation({
    status,
    conversation: conversation.conversation,
    identity,
    pauses: conversation.pauses,
    audioOffsetMs,
    titleLanguage,
  });
  const upload = useConversationAudioUpload({
    conversationId: identity?.id ?? null,
    startedAt: identity?.startedAt ?? null,
    recording: conversation.recording,
    saved: save.saved,
    // Nothing said, so nothing is ever saved: no upload will come. A refused save is
    // not this: a later speaker edit saves again, and the upload follows it.
    abandoned: !running && identity !== null && conversation.conversation.turns.length === 0,
  });
  return { audioOffsetMs, save, upload };
}
