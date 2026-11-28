/**
 * "Vietnamese → English · 12 min · 8 lines": the line under a conversation's title,
 * wherever a conversation is listed (History, and Home's recent list).
 */

import type { Translate } from '@chatofy/i18n';
import type { ConversationSummary } from '@chatofy/types';
import { languageNameKey } from '@/translate/status-text';
import { durationMinutes, languageLine } from './history-format';

export function describeConversation(t: Translate, conversation: ConversationSummary): string {
  const line = languageLine(conversation.languages);
  const to = t(languageNameKey(line.to));
  const languages =
    line.kind === 'detect'
      ? `${t('web.history.autoDetect')} → ${to}`
      : `${t(languageNameKey(line.from ?? line.to))} → ${to}`;
  const minutes = durationMinutes(conversation);
  const turns =
    conversation.turnCount === 1
      ? t('web.history.turnCountOne')
      : t('web.history.turnCount', { count: String(conversation.turnCount) });
  return [
    languages,
    minutes > 0 ? t('web.history.duration', { minutes: String(minutes) }) : null,
    turns,
  ]
    .filter(Boolean)
    .join(' · ');
}
