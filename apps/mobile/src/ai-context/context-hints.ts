/**
 * The chosen AI Context as the hints a translation session starts with — topic,
 * keywords, inline glossary, style — by the same rules as web's
 * `use-translation-contexts.ts`. An id that names no context (deleted, or a team the
 * reader left) resolves to none, and the session starts without hints.
 */

import type { TranslationContext, TranslationHints } from '@chatofy/types';

/** Every context the reader may use, own first, then each team's, as one list. */
export interface AvailableContexts {
  personal: TranslationContext[];
  teams: { teamId: string; name: string; contexts: TranslationContext[] }[];
}

export function allContexts(available: AvailableContexts | undefined): TranslationContext[] {
  if (!available) return [];
  return [...available.personal, ...available.teams.flatMap((team) => team.contexts)];
}

export function resolveContext(
  contexts: readonly TranslationContext[],
  contextId: string | null,
): TranslationContext | null {
  if (!contextId) return null;
  return contexts.find((context) => context.id === contextId) ?? null;
}

export function toHints(context: TranslationContext | null): TranslationHints | undefined {
  if (!context) return undefined;
  const hints: TranslationHints = {};
  if (context.topic) hints.topic = context.topic;
  if (context.hotwords.length) hints.hotwords = context.hotwords;
  if (context.glossary.length) hints.glossary = context.glossary;
  if (context.style) hints.style = context.style;
  return Object.keys(hints).length ? hints : undefined;
}
