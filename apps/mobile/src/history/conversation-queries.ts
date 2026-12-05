/**
 * The query keys and reads of one stored conversation, shared by its page and by the
 * actions offered on a History row — so a row's Copy or Download reads what the page
 * already fetched, and the page opens instantly after a row fetched it.
 */

import { ApiClientError } from '@chatofy/api-client';
import type { MinutesContent } from '@chatofy/types';
import { getConversation, getConversationMinutes } from '@/clients/api-client';

export const conversationKey = (conversationId: string) =>
  ['conversation', conversationId] as const;

export const conversationMinutesKey = (conversationId: string) =>
  ['conversation', conversationId, 'minutes'] as const;

export const fetchConversation = (conversationId: string) => getConversation(conversationId);

/** The stored minutes, or null when none were generated: that is an answer, not a failure. */
export async function fetchMinutesOrNull(conversationId: string): Promise<MinutesContent | null> {
  try {
    return (await getConversationMinutes(conversationId)).minutes;
  } catch (err) {
    if (err instanceof ApiClientError && err.status === 404) return null;
    throw err;
  }
}
