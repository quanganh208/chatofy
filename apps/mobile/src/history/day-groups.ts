/**
 * Conversations grouped under the day they started — "Today", "Yesterday", then the
 * date — as web's History groups them, in the interface language.
 *
 * Words come from `Intl.RelativeTimeFormat` where the engine has it, and fall back to
 * the plain date where it does not (an older Hermes), so a phone never shows an
 * English word in a Vietnamese list. Pure apart from `Intl`, so it is checkable.
 */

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

function capitalise(text: string, locale: string): string {
  return text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);
}

export function dayLabel(then: Date, now: Date, locale: string): string {
  const ago = daysAgo(then, now);
  if ((ago === 0 || ago === 1) && typeof Intl.RelativeTimeFormat === 'function') {
    const relative = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(-ago, 'day');
    return capitalise(relative, locale);
  }
  const sameYear = then.getFullYear() === now.getFullYear();
  return capitalise(
    new Intl.DateTimeFormat(locale, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      ...(sameYear ? {} : { year: 'numeric' }),
    }).format(then),
    locale,
  );
}

/** Groups `items` (newest first, as the API lists them) under the day each started. */
export function groupByDay<T extends { startedAt: string }>(
  items: readonly T[],
  locale: string,
  now: Date = new Date(),
): DayGroup<T>[] {
  return groupByDayOf(items, (item) => item.startedAt, locale, now);
}

/** Groups `items`, newest first, under the local day of the time `at` reads from each. */
export function groupByDayOf<T>(
  items: readonly T[],
  at: (item: T) => string,
  locale: string,
  now: Date = new Date(),
): DayGroup<T>[] {
  const groups: DayGroup<T>[] = [];
  for (const item of items) {
    const started = new Date(at(item));
    const key = dayKey(started);
    const last = groups.at(-1);
    if (last && last.key === key) last.items.push(item);
    else groups.push({ key, label: dayLabel(started, now, locale), items: [item] });
  }
  return groups;
}
