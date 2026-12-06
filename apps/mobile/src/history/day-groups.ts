/**
 * Conversations grouped under the day they started — "Today", "Yesterday", then the
 * date — as web's History groups them, in the interface language.
 *
 * The two named days come from the dictionary (Billing's usage headings, the same
 * words web's `Intl.RelativeTimeFormat` writes), never from `RelativeTimeFormat`
 * itself: Hermes on Android does not have it, and the date fallback then ran for
 * every day. Pure apart from `Intl.DateTimeFormat`, so it is checkable.
 */

import { formatDateWithMonth } from './conversation-formatting.ts';

export interface DayGroup<T> {
  /** `YYYY-MM-DD` in local time: stable across a re-render, unique per day. */
  key: string;
  label: string;
  items: T[];
}

function dayKey(date: Date): string {
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/** Whole local days from `then` to `now`: 0 today, 1 yesterday. */
function daysAgo(then: Date, now: Date): number {
  const start = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  return Math.round((start(now) - start(then)) / 86_400_000);
}

/** The translated names of the two days that have one. */
export interface DayNames {
  today: string;
  yesterday: string;
}

/** The name of `then` when it is today or yesterday, else null. */
function namedDay(then: Date, now: Date, names: DayNames): string | null {
  const ago = daysAgo(then, now);
  return ago === 0 ? names.today : ago === 1 ? names.yesterday : null;
}

/**
 * History's heading, by web's rule: Today and Yesterday by name, else the weekday and
 * the day with its month and no year — the list runs newest first, so its order
 * already says which year a heading belongs to.
 */
export function historyDayLabel(then: Date, now: Date, locale: string, names: DayNames): string {
  return (
    namedDay(then, now, names) ??
    formatDateWithMonth(locale, then, { weekday: 'long', day: 'numeric' })
  );
}

/** Groups `items` (newest first, as the API lists them) under the day each started. */
export function groupByDay<T extends { startedAt: string }>(
  items: readonly T[],
  locale: string,
  names: DayNames,
  now: Date = new Date(),
): DayGroup<T>[] {
  return groupByDayOf(
    items,
    (item) => item.startedAt,
    (then) => historyDayLabel(then, now, locale, names),
  );
}

/**
 * Groups `items`, newest first, under the local day of the time `at` reads from each.
 *
 * Only CONSECUTIVE items share a group: the list is ordered by the server's clock
 * and headed by the client's, so a day can come back after another one. It then
 * gets a second heading rather than pulling its item out of order, and a key of its
 * own (`2026-11-28#2`) so the two sections stay distinct.
 */
export function groupByDayOf<T>(
  items: readonly T[],
  at: (item: T) => string,
  label: (then: Date) => string,
): DayGroup<T>[] {
  const groups: DayGroup<T>[] = [];
  const seen = new Map<string, number>();
  let openDay: string | undefined;
  for (const item of items) {
    const started = new Date(at(item));
    const day = dayKey(started);
    const last = groups.at(-1);
    if (last && openDay === day) {
      last.items.push(item);
      continue;
    }
    openDay = day;
    const count = (seen.get(day) ?? 0) + 1;
    seen.set(day, count);
    const key = count === 1 ? day : `${day}#${count}`;
    groups.push({ key, label: label(started), items: [item] });
  }
  return groups;
}
