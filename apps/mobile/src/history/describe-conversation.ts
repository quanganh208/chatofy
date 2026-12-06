/**
 * "Two-way · Vietnamese ⇆ English · 12 min · 8 turns": the line under a
 * conversation's title wherever one is listed (History, and Home's recent list) —
 * web's compact meta line, with the direction written as an arrow character since a
 * plain line of text has no icon. `spokenConversation` is the same facts with the
 * arrow as a word, for a screen reader.
 */

import type { Translate } from '@chatofy/i18n';
import type { ConversationSummary } from '@chatofy/types';
import {
  durationMinutes,
  kindWord,
  languagePairSpoken,
  languagePairText,
  turnCountLabel,
} from './conversation-formatting.ts';

type Described = Pick<
  ConversationSummary,
  'kind' | 'languages' | 'startedAt' | 'endedAt' | 'pausedMs' | 'turnCount'
>;

function facts(t: Translate, conversation: Described, pair: string): string {
  return [
    kindWord(conversation, t),
    pair,
    t('web.history.duration', { minutes: durationMinutes(conversation) }),
    turnCountLabel(t, conversation.turnCount),
  ].join(' · ');
}

export function describeConversation(t: Translate, conversation: Described): string {
  return facts(t, conversation, languagePairText(conversation, t));
}

export function spokenConversation(t: Translate, conversation: Described): string {
  return facts(t, conversation, languagePairSpoken(conversation, t));
}
