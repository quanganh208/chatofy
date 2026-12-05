/**
 * Uploads a conversation's recording once its transcript is saved, as web's
 * `use-conversation-audio-upload.ts` does: the row has to exist before anything can
 * point at it, and a recording that fails to store leaves the transcript exactly as it
 * would have been. One attempt per conversation; a retryable failure offers a retry.
 *
 * It also owns the file on disk. A recording is removed once stored or refused for
 * good, and also when it can never be sent: a newer conversation superseded it,
 * nothing was said so nothing was saved, the save failed for good, or the screen went
 * away. Whatever an earlier launch left behind is swept as the screen mounts.
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { HISTORY_LIMITS } from '@chatofy/types';
import { recordingOffsetMs } from './elapsed-time';
import type { ConversationRecording } from './recording-audio-capture';
import { classifySaveFailure, type SaveFailure } from './save-conversation';
import {
  discardRecording,
  sweepRecordings,
  uploadConversationAudio,
} from './upload-conversation-audio';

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
  /** No save will ever exist for this conversation: nothing said, or refused for good. */
  abandoned: boolean;
}

/** The file this hook holds, and whether an upload of it is running now. */
interface Held {
  id: string;
  recording: ConversationRecording;
  sending: boolean;
}

export function useConversationAudioUpload({
  conversationId,
  startedAt,
  recording,
  saved,
  abandoned,
}: Input): ConversationAudioUpload {
  const [result, setResult] = useState<{ id: string; outcome: 'uploaded' | SaveFailure } | null>(
    null,
  );
  const attemptedForRef = useRef<string | null>(null);
  const heldRef = useRef<Held | null>(null);
  // The conversation on screen now. A slow upload for an earlier one must not write its
  // outcome over this one's, as web guards it.
  const currentIdRef = useRef(conversationId);
  useLayoutEffect(() => {
    currentIdRef.current = conversationId;
  }, [conversationId]);

  // Lets go of the held file, unless an upload of it is running: that upload
  // discards it itself once it sees the file is no longer held.
  const release = useCallback(() => {
    const held = heldRef.current;
    heldRef.current = null;
    if (held && !held.sending) discardRecording(held.recording);
  }, []);

  useEffect(() => {
    sweepRecordings();
    return release;
  }, [release]);

  // A new recording (or none, as a new run starts) supersedes the one held.
  useEffect(() => {
    const held = heldRef.current;
    if (held && (held.id !== conversationId || held.recording !== recording)) release();
    if (conversationId && recording && !heldRef.current) {
      heldRef.current = { id: conversationId, recording, sending: false };
    }
  }, [conversationId, recording, release]);

  // Re-checked when the recording arrives: it lands after the stop that abandoned it.
  useEffect(() => {
    if (abandoned && !saved && recording) release();
  }, [abandoned, saved, recording, release]);

  const send = useCallback(async (id: string, file: ConversationRecording, began: string) => {
    const held = heldRef.current;
    if (held?.recording === file) held.sending = true;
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
    const stillHeld = heldRef.current?.recording === file;
    if (stillHeld && heldRef.current) heldRef.current.sending = false;
    // Stored, refused for good, or superseded meanwhile: no further use for the file.
    if (outcome !== 'retryable' || !stillHeld) {
      discardRecording(file);
      if (stillHeld) heldRef.current = null;
    }
    if (currentIdRef.current === id) setResult({ id, outcome });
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
