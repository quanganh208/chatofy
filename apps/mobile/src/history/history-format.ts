/**
 * What a stored conversation is called in History, and the search term sent for
 * it. Pure, so the rules are tested without a screen.
 */

import { SEARCH_LIMITS, type ConversationSummary } from '@chatofy/types';

/** The search term to send: trimmed, and empty while it is too short for the API to accept. */
export function searchTerm(raw: string): string {
  const trimmed = raw.trim();
  return trimmed.length >= SEARCH_LIMITS.MIN_CHARS ? trimmed.slice(0, SEARCH_LIMITS.MAX_CHARS) : '';
}

/** What the conversation is called: its written title, else the start of what was said. */
export function titleOf(
  conversation: Pick<ConversationSummary, 'title' | 'preview'>,
): string | null {
  const title = conversation.title?.trim();
  if (title) return title;
  const preview = conversation.preview.trim();
  return preview.length > 0 ? preview : null;
}
