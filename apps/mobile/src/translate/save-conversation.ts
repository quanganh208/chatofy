/**
 * Turns a finished translate conversation into the body `PUT /conversations/:id`
 * takes, and says what a failed save means for the reader.
 *
 * The projection of turns is `toConversationTurns` from `@chatofy/realtime-client`,
 * the one web saves with, so a conversation reads the same in History whichever
 * device it was spoken on.
 */

import {
  toConversationTurns,
  type PauseInterval,
  type TurnKeyedTranscript,
} from '@chatofy/realtime-client';
import type {
  ConversationTurn,
  LanguageCode,
  SaveConversationRequest,
  SessionLanguagePair,
} from '@chatofy/types';
import { ApiClientError } from '@chatofy/api-client';
import type { MessageKey } from '@chatofy/i18n';
import { storedLanguages } from './translate-mode.ts';

export type SaveFailure = 'retryable' | 'terminal';

/** Statuses that resending the same body can never fix. Anything else may be transient. */
const TERMINAL_STATUSES = new Set([400, 401, 404, 409, 413, 415]);

export function classifySaveFailure(err: unknown): SaveFailure {
  return err instanceof ApiClientError && TERMINAL_STATUSES.has(err.status)
    ? 'terminal'
    : 'retryable';
}

/** Total paused time, counting only intervals that have ended. */
export function pausedMsOf(pauses: readonly PauseInterval[]): number {
  return pauses.reduce(
    (total, pause) =>
      pause.endedAt === null ? total : total + Math.max(0, pause.endedAt - pause.startedAt),
    0,
  );
}

export interface SaveInput {
  conversation: Pick<
    TurnKeyedTranscript,
    'turns' | 'speakers' | 'attributions' | 'captures' | 'displays'
  > &
    Partial<Pick<TurnKeyedTranscript, 'blockTranslations'>>;
  identity: { startedAt: string; pair: SessionLanguagePair; askedTwoWay: boolean };
  /** Every pause, for the paused total History takes off the duration. */
  pauses: readonly PauseInterval[];
  /**
   * The pauses a stored offset leaves out: `pauses` when the recording paused with the
   * conversation, none when it recorded through them. Defaults to `pauses`.
   */
  offsetPauses?: readonly PauseInterval[];
  /** The instant the conversation ended; the first save decides it and retries repeat it. */
  endedAt: string;
  /** Where the recording began relative to the conversation; null without one. */
  audioOffsetMs?: number | null;
  /** The language the title is written in: the reader's, like the minutes. */
  titleLanguage?: LanguageCode;
}

/** The save body, or null when nothing was said (there is nothing to keep). */
export function buildSaveRequest(input: SaveInput): SaveConversationRequest | null {
  const { conversation, identity, pauses, endedAt } = input;
  if (conversation.turns.length === 0) return null;
  const startedAtMs = Date.parse(identity.startedAt);
  const spanMs = Math.max(0, Date.parse(endedAt) - startedAtMs);
  return {
    languages: storedLanguages(identity.pair),
    startedAt: identity.startedAt,
    endedAt,
    turns: conversationTurnsOf(input),
    audioOffsetMs: input.audioOffsetMs ?? null,
    // Bounded by the span: a clock that steps mid-pause could push the total past the
    // conversation's length, which the API refuses with a 400 that is never retried.
    pausedMs: Math.min(Math.max(0, Math.round(pausedMsOf(pauses))), spanMs),
    mode: identity.askedTwoWay ? 'two-way' : 'one-way',
    titleLanguage: input.titleLanguage ?? 'en',
  };
}

/** The turns as History stores them: display blocks, grouped and repaired. */
export function conversationTurnsOf(
  input: Pick<SaveInput, 'conversation' | 'identity' | 'pauses' | 'offsetPauses'>,
): ConversationTurn[] {
  return toConversationTurns(
    input.conversation,
    Date.parse(input.identity.startedAt),
    input.offsetPauses ?? input.pauses,
  );
}

/**
 * What an edit after the save changes: who spoke and what was said. A rename or a
 * re-attribution after the conversation ended changes it, and is saved again.
 */
export function saveSignature(turns: readonly ConversationTurn[]): string {
  return turns
    .map(
      (turn) =>
        `${turn.speakerLabel ?? ''}|${turn.displayText ?? turn.sourceText}|${JSON.stringify(turn.translations)}`,
    )
    .join('\0');
}

/**
 * The sentence for a failed save. With the conversation already stored, only the
 * edits after it are missing, and "has not been saved" would be false.
 */
export function saveFailureKey(failure: SaveFailure, saved: boolean): MessageKey {
  if (saved) return 'web.translate.saveEditsFailed';
  return failure === 'retryable'
    ? 'web.translate.saveFailedRetryable'
    : 'web.translate.saveFailedTerminal';
}
