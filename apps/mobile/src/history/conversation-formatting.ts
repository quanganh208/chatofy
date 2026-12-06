/**
 * The facts of a stored conversation in words — when, how long, which languages,
 * who spoke — by web's History rules, so a row or a header reads the same on a phone
 * as in the browser. Pure apart from `Intl`, so the wording rules are tested without
 * a screen.
 */

import type { Translate } from '@chatofy/i18n';
import type { ConversationSummary, ConversationTurn, LanguageCode } from '@chatofy/types';
import { languageNameKey } from '../translate/status-text.ts';

type DateParts = Omit<Intl.DateTimeFormatOptions, 'month' | 'dateStyle' | 'timeStyle'>;

/**
 * A calendar date with its month: Vietnamese spells the month out ("29 tháng 11"),
 * because its short form reads as machine output; English and Chinese keep it short.
 */
export function formatDateWithMonth(locale: string, date: Date, parts: DateParts): string {
  const month = locale === 'vi' ? 'long' : 'short';
  return date.toLocaleDateString(locale, { ...parts, month });
}

/** The time of day a conversation started, in the reader's locale. */
export function formatTime(iso: string, locale: string): string {
  return new Date(iso).toLocaleTimeString(locale, { timeStyle: 'short' });
}

/** "09:12–09:40": when the conversation started and ended. */
export function formatTimeRange(
  conversation: Pick<ConversationSummary, 'startedAt' | 'endedAt'>,
  locale: string,
  t: Translate,
): string {
  return t('web.history.timeRange', {
    start: formatTime(conversation.startedAt, locale),
    end: formatTime(conversation.endedAt, locale),
  });
}

/** "Nov 12, 2026": the date a conversation's header and files lead with. */
export function formatConversationDate(
  conversation: Pick<ConversationSummary, 'startedAt'>,
  locale: string,
): string {
  return formatDateWithMonth(locale, new Date(conversation.startedAt), {
    year: 'numeric',
    day: 'numeric',
  });
}

/** How long the conversation was active, in ms: its span less the time it was paused. */
export function activeDurationMs(
  conversation: Pick<ConversationSummary, 'startedAt' | 'endedAt' | 'pausedMs'>,
): number {
  const span = Date.parse(conversation.endedAt) - Date.parse(conversation.startedAt);
  if (!Number.isFinite(span)) return 0;
  return Math.max(0, span - conversation.pausedMs);
}

/**
 * Whole minutes to the nearest, never fewer than one: a 40-second conversation reads
 * "1 min" rather than "0 min", and the length is always shown.
 */
export function durationMinutes(
  conversation: Pick<ConversationSummary, 'startedAt' | 'endedAt' | 'pausedMs'>,
): number {
  return Math.max(1, Math.round(activeDurationMs(conversation) / 60_000));
}

/** "1 turn" / "8 turns". */
export function turnCountLabel(t: Translate, count: number): string {
  return count === 1 ? t('web.history.turnCountOne') : t('web.history.turnCount', { count });
}

/** "2 speakers: Lan, John", or the count alone when nobody was named. */
export function speakersLabel(
  t: Translate,
  conversation: Pick<ConversationSummary, 'speakerCount' | 'speakers'>,
): string {
  const { speakerCount: count, speakers } = conversation;
  if (speakers.length === 0) {
    return count === 1
      ? t('web.history.speakerCountOne')
      : t('web.history.speakerCount', { count });
  }
  const names = speakers.join(', ');
  return count === 1
    ? t('web.history.speakersNamedOne', { names })
    : t('web.history.speakersNamed', { count, names });
}

/**
 * Who said a stored turn: the label the reader confirmed, else Speaker A or B by
 * side — composed here from the dictionary rather than stored, so it follows the
 * interface language.
 */
export function speakerName(
  turn: Pick<ConversationTurn, 'speakerLabel' | 'speakerRole'>,
  t: Translate,
): string {
  return (
    turn.speakerLabel ??
    t(turn.speakerRole === 'speaker_a' ? 'web.history.speakerA' : 'web.history.speakerB')
  );
}

/**
 * "Vietnamese ⇆ English", "Auto-detect → English": the pair web's meta line draws
 * with an icon, written with the matching arrow character. An auto-detected
 * conversation stores its output language first, so that is the one named.
 */
export function languagePairText(
  conversation: Pick<ConversationSummary, 'kind' | 'languages'>,
  t: Translate,
): string {
  const name = (code: LanguageCode) => t(languageNameKey(code));
  const [first, second] = conversation.languages as [LanguageCode, LanguageCode];
  if (conversation.kind === 'auto-detect') return `${t('web.history.autoDetect')} → ${name(first)}`;
  const arrow = conversation.kind === 'two-way' ? '⇆' : '→';
  return `${name(first)} ${arrow} ${name(second)}`;
}

/**
 * The same pair as a screen reader should say it: the arrow as a word ("to", "and"),
 * because a reader announces an arrow glyph by its Unicode name or not at all.
 */
export function languagePairSpoken(
  conversation: Pick<ConversationSummary, 'kind' | 'languages'>,
  t: Translate,
): string {
  const name = (code: LanguageCode) => t(languageNameKey(code));
  const [first, second] = conversation.languages as [LanguageCode, LanguageCode];
  if (conversation.kind === 'auto-detect') {
    return `${t('web.history.autoDetect')} ${t('web.history.pairToSpoken')} ${name(first)}`;
  }
  const word =
    conversation.kind === 'two-way'
      ? t('web.history.pairAndSpoken')
      : t('web.history.pairToSpoken');
  return `${name(first)} ${word} ${name(second)}`;
}

/** "Two-way" for a two-way conversation; "One-way" for one-way and auto-detected. */
export function kindWord(conversation: Pick<ConversationSummary, 'kind'>, t: Translate): string {
  return conversation.kind === 'two-way'
    ? t('web.history.kindTwoWay')
    : t('web.history.kindOneWay');
}
