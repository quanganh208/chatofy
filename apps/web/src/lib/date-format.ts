/**
 * One rule for the month in a calendar date: Vietnamese spells it out
 * ("29 tháng 11"), because its short form, "29 thg 11", reads as machine output.
 * English and Chinese keep the short month.
 *
 * Every web date that shows a month goes through here so the rule lives once.
 * The caller passes the other parts (year, day, weekday) and never `month`.
 */
export type DateParts = Omit<Intl.DateTimeFormatOptions, 'month' | 'dateStyle' | 'timeStyle'>;

export function formatDateWithMonth(locale: string, date: Date, parts: DateParts): string {
  const month = locale === 'vi' ? 'long' : 'short';
  return date.toLocaleDateString(locale, { ...parts, month });
}
