/**
 * Saves a translate conversation once it has finished, and again after an edit — a
 * speaker named or a turn re-attributed once the talking stopped — as web's
 * `use-conversation-save.ts` does.
 *
 * A save is a PUT keyed by the conversation id, so sending it again replaces rather
 * than duplicates. The first attempt decides when the conversation ended and every
 * later one repeats that instant. Edits are coalesced, so a name typed letter by
 * letter is one save, not one per letter. `saved` outlives a later failure: once the
 * row exists, a failed edit leaves the stored conversation as it was.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type {
  ConversationStatus,
  PauseInterval,
  TurnKeyedTranscript,
} from '@chatofy/realtime-client';
import type { LanguageCode } from '@chatofy/types';
import { saveConversation } from '@/clients/api-client';
import {
  buildSaveRequest,
  classifySaveFailure,
  conversationTurnsOf,
  saveSignature,
  type SaveFailure,
} from './save-conversation';
import type { ConversationIdentity } from './conversation-identity';

/** How long an edit waits for the next one before the save goes. */
const EDIT_COALESCE_MS = 800;

export interface ConversationSave {
  saved: boolean;
  saving: boolean;
  failure: SaveFailure | null;
  retry: () => void;
}

interface Input {
  status: ConversationStatus;
  conversation: TurnKeyedTranscript;
  identity: ConversationIdentity | null;
  pauses: readonly PauseInterval[];
  offsetPauses: readonly PauseInterval[];
  audioOffsetMs: number | null;
  titleLanguage: LanguageCode;
}

interface Outcome {
  id: string;
  saved: boolean;
  saving: boolean;
  failure: SaveFailure | null;
}

export function useSaveConversation(input: Input): ConversationSave {
  const { status, identity } = input;
  const running = status !== 'idle';
  const queryClient = useQueryClient();
  // The outcome belongs to ONE conversation; a new one starts clean without a reset effect.
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  const latestRef = useRef(input);
  useEffect(() => {
    latestRef.current = input;
  });
  const endedAtRef = useRef<{ id: string; at: string } | null>(null);
  const savedIdRef = useRef<string | null>(null);
  const firstWriteForRef = useRef<string | null>(null);
  const editPendingRef = useRef(false);
  const inFlightRef = useRef<Promise<void>>(Promise.resolve());

  const enqueue = useCallback(() => {
    const {
      conversation,
      identity: who,
      pauses,
      offsetPauses,
      audioOffsetMs,
      titleLanguage,
    } = latestRef.current;
    if (!who) return;
    if (endedAtRef.current?.id !== who.id) {
      endedAtRef.current = { id: who.id, at: new Date().toISOString() };
    }
    const body = buildSaveRequest({
      conversation,
      identity: who,
      pauses,
      offsetPauses,
      endedAt: endedAtRef.current.at,
      audioOffsetMs,
      titleLanguage,
    });
    // Nothing was said: there is nothing to keep, and nothing to report.
    if (!body) return;
    const id = who.id;
    const wasSaved = savedIdRef.current === id;
    setOutcome({ id, saved: wasSaved, saving: true, failure: null });
    inFlightRef.current = inFlightRef.current.then(async () => {
      try {
        await saveConversation(id, body);
        savedIdRef.current = id;
        setOutcome({ id, saved: true, saving: false, failure: null });
        // The History tab stays mounted and React Native has no window focus to refetch on.
        void queryClient.invalidateQueries({ queryKey: ['conversations'] });
      } catch (err) {
        setOutcome({
          id,
          saved: savedIdRef.current === id,
          saving: false,
          failure: classifySaveFailure(err),
        });
      }
    });
  }, [queryClient]);

  const turns = useMemo(
    () =>
      running || !identity
        ? []
        : conversationTurnsOf({
            conversation: input.conversation,
            identity,
            pauses: input.pauses,
            offsetPauses: input.offsetPauses,
          }),
    [running, identity, input.conversation, input.pauses, input.offsetPauses],
  );
  const signature = running ? '' : saveSignature(turns);
  const conversationId = identity?.id ?? null;

  // The first write fires on the falling edge; every later change is an edit, saved
  // once the reader pauses.
  useEffect(() => {
    if (running || signature === '' || !conversationId) return;
    if (firstWriteForRef.current !== conversationId) {
      firstWriteForRef.current = conversationId;
      enqueue();
      return;
    }
    editPendingRef.current = true;
    const timer = setTimeout(() => {
      editPendingRef.current = false;
      enqueue();
    }, EDIT_COALESCE_MS);
    return () => clearTimeout(timer);
  }, [running, signature, conversationId, enqueue]);

  // Leaving the screen mid-coalesce must not drop the edit.
  useEffect(
    () => () => {
      if (!editPendingRef.current) return;
      editPendingRef.current = false;
      enqueue();
    },
    [enqueue],
  );

  const current = outcome && outcome.id === conversationId ? outcome : null;
  const failure = current?.failure ?? null;
  const retry = useCallback(() => {
    if (failure === 'retryable') enqueue();
  }, [failure, enqueue]);

  return {
    saved: current?.saved ?? false,
    saving: current?.saving ?? false,
    failure,
    retry,
  };
}
