/**
 * Uploads a conversation's recording once its transcript is saved, as web's
 * `use-conversation-audio-upload.ts` does: the row has to exist before anything can
 * point at it, and a recording that fails to store leaves the transcript exactly as it
 * would have been. One attempt per conversation; a retryable failure offers a retry.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { HISTORY_LIMITS } from '@chatofy/types';
import { recordingOffsetMs } from './elapsed-time';
import type { ConversationRecording } from './recording-audio-capture';
import { classifySaveFailure, type SaveFailure } from './save-conversation';
import { discardRecording, uploadConversationAudio } from './upload-conversation-audio';

export interface ConversationAudioUpload {
  uploading: boolean;
  failure: SaveFailure | null;
  retry: () => void;
}

interface Input {
  conversationId: string | null;
  startedAt: string | null;
  recording: ConversationRecording | null;
  saved: boolean;
}

export function useConversationAudioUpload({
  conversationId,
  startedAt,
  recording,
  saved,
}: Input): ConversationAudioUpload {
  const [result, setResult] = useState<{ id: string; outcome: 'uploaded' | SaveFailure } | null>(
    null,
  );
  const attemptedForRef = useRef<string | null>(null);

  const send = useCallback(async (id: string, file: ConversationRecording, began: string) => {
    let outcome: 'uploaded' | SaveFailure;
    try {
      await uploadConversationAudio(
        id,
        file,
        recordingOffsetMs(file.startedAtMs, began, HISTORY_LIMITS.MAX_DURATION_MS) ?? 0,
      );
      outcome = 'uploaded';
    } catch (err) {
      outcome = classifySaveFailure(err);
    }
    // Stored, or refused for good: the phone has no further use for the file.
    if (outcome !== 'retryable') discardRecording(file);
    setResult({ id, outcome });
  }, []);

  const ready = Boolean(conversationId && startedAt && recording && saved);
  useEffect(() => {
    if (!conversationId || !startedAt || !recording || !saved) return;
    if (attemptedForRef.current === conversationId) return;
    attemptedForRef.current = conversationId;
    void send(conversationId, recording, startedAt);
  }, [conversationId, startedAt, recording, saved, send]);

  const outcome = result && result.id === conversationId ? result.outcome : null;
  const failure = outcome === 'uploaded' ? null : outcome;

  const retry = useCallback(() => {
    if (failure !== 'retryable' || !conversationId || !startedAt || !recording) return;
    setResult(null);
    void send(conversationId, recording, startedAt);
  }, [failure, conversationId, startedAt, recording, send]);

  return { uploading: ready && outcome === null, failure, retry };
}
