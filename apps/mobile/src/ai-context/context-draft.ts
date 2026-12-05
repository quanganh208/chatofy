/**
 * An AI Context being written: the form's fields as the reader types them, and the
 * rules web's editor applies before it saves. Keywords are one per line, trimmed,
 * blank lines dropped. The same shape and rules as web's `ai-context-draft.ts`, so a
 * context saved from the phone reads the same on web.
 */

import {
  CONTEXT_LIMITS,
  type SaveTranslationContextRequest,
  type TranslationContext,
} from '@chatofy/types';

export type ContextStyle = 'neutral' | 'formal' | 'casual';

export interface ContextDraft {
  id: string;
  name: string;
  topic: string;
  hotwords: string;
  glossaryId: string | null;
  style: ContextStyle;
}

export const emptyDraft = (id: string): ContextDraft => ({
  id,
  name: '',
  topic: '',
  hotwords: '',
  glossaryId: null,
  style: 'neutral',
});

export const draftOf = (context: TranslationContext): ContextDraft => ({
  id: context.id,
  name: context.name,
  topic: context.topic ?? '',
  hotwords: context.hotwords.join('\n'),
  glossaryId: context.linkedGlossaryId ?? null,
  style: context.style ?? 'neutral',
});

export const keywordsOf = (raw: string): string[] =>
  raw
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

export const keywordTooLong = (raw: string): boolean =>
  keywordsOf(raw).some((line) => line.length > CONTEXT_LIMITS.MAX_HOTWORD_CHARS);

export const tooManyKeywords = (raw: string): boolean =>
  keywordsOf(raw).length > CONTEXT_LIMITS.MAX_HOTWORDS;

/** Whether the draft may be saved: a name, and keywords within both limits. */
export const canSave = (draft: ContextDraft): boolean =>
  draft.name.trim().length > 0 &&
  !keywordTooLong(draft.hotwords) &&
  !tooManyKeywords(draft.hotwords);

/** What the API stores. The inline glossary stays empty: a linked glossary replaces it. */
export const requestOf = (draft: ContextDraft): SaveTranslationContextRequest => ({
  name: draft.name.trim(),
  topic: draft.topic.trim() || null,
  hotwords: keywordsOf(draft.hotwords),
  glossary: [],
  style: draft.style,
  glossaryId: draft.glossaryId,
});

/**
 * Whether the reader has written anything since the editor opened — what web's
 * unsaved-draft guard asks before the editor may be left without Save or Cancel.
 */
export const draftChanged = (from: ContextDraft, to: ContextDraft): boolean =>
  from.name !== to.name ||
  from.topic !== to.topic ||
  from.hotwords !== to.hotwords ||
  from.glossaryId !== to.glossaryId ||
  from.style !== to.style;
