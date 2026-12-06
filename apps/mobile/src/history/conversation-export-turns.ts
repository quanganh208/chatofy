/**
 * What every export format reads off a stored conversation, by the same rules as
 * web's exports and the detail screen: a line marked `0:06` on screen is `0:06` in
 * the file, a turn shown with no time has none, and a translation the screen would
 * not show is not in the file either.
 */

import type { Translate } from '@chatofy/i18n';
import {
  primaryTranslation,
  type Conversation,
  type ConversationTurn,
  type LanguageCode,
} from '@chatofy/types';
import {
  formatConversationDate,
  formatTimeRange,
  languagePairText,
} from './conversation-formatting.ts';
import { mediaOffset } from './transcript-time.ts';

/** The fallback the header uses for a conversation that was never titled. */
export function exportTitle(conversation: Pick<Conversation, 'title'>, t: Translate): string {
  return conversation.title ?? t('web.history.untitled');
}

/** "Nov 12, 2026 · 7:58 AM–8:00 AM · Vietnamese ⇆ English", the file's subtitle. */
export function exportMetaLine(conversation: Conversation, t: Translate, locale: string): string {
  return [
    formatConversationDate(conversation, locale),
    formatTimeRange(conversation, locale, t),
    languagePairText(conversation, t),
  ].join(' · ');
}

/**
 * The turn's translations, the one the screen shows first. Renderings into a
 * language the turn was itself spoken in are left out (they repeat the source),
 * except the screen's own pick; empty and repeated ones are dropped.
 */
export function turnTranslations(
  turn: Pick<ConversationTurn, 'sourceLanguages' | 'translations'>,
  languages: readonly LanguageCode[],
): string[] {
  const codes = [
    ...languages,
    ...(Object.keys(turn.translations) as LanguageCode[]).filter((c) => !languages.includes(c)),
  ].filter((code) => !turn.sourceLanguages.includes(code));
  const all = [
    primaryTranslation(turn, languages),
    ...codes.map((code) => turn.translations[code] ?? ''),
  ];
  return [...new Set(all.map((text) => text.trim()).filter((text) => text !== ''))];
}

/** What the turn reads as on screen: the repaired rendering when there is one. */
export function turnText(turn: Pick<ConversationTurn, 'displayText' | 'sourceText'>): string {
  return (turn.displayText ?? turn.sourceText).trim();
}

/** The turns a file carries: every one with something to read. */
export function exportTurns(conversation: Pick<Conversation, 'turns' | 'languages'>) {
  return conversation.turns.filter(
    (turn) => turnText(turn) !== '' || turnTranslations(turn, conversation.languages).length > 0,
  );
}

/** Where a turn sits in the recording, or null when nothing was measured for it. */
export function turnStart(
  turn: Pick<ConversationTurn, 'offsetMs'>,
  conversation: Pick<Conversation, 'audioOffsetMs'>,
): number | null {
  return mediaOffset(turn.offsetMs, conversation.audioOffsetMs);
}

/**
 * A text as its non-blank lines: a blank line inside a turn would end the turn in
 * `.txt`, a quote in Markdown and a cue in SRT.
 */
export function textLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '');
}
