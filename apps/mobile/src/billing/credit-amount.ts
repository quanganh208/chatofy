/**
 * Credit amounts in words. The API already sends credits rounded to two
 * decimals, so this only formats: grouping, no trailing zeros, and the English
 * singular the catalogue writes by hand (it has no plural rules).
 */

import type { MessageKey } from '@chatofy/i18n';

export interface CreditMessage {
  key: MessageKey;
  vars?: { credits: string };
}

const numberFormat = (locale: string) =>
  new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });

/** "1 credit", "2.5 credits". The sign is dropped; a caller that shows one adds it. */
export function creditAmountMessage(credits: number, locale = 'en'): CreditMessage {
  const magnitude = Math.abs(credits);
  if (magnitude === 1) return { key: 'common.billing.creditAmountOne' };
  return {
    key: 'common.billing.creditAmount',
    vars: { credits: numberFormat(locale).format(magnitude) },
  };
}

/** The sign a usage row leads with: spends read "−", grants "+", a zero row nothing. */
export function creditSign(credits: number): string {
  if (credits > 0) return '+';
  if (credits < 0) return '−';
  return '';
}

/**
 * A reset date or a usage day, e.g. "Dec 1, 2026" — web's `formatDay`, whose month is
 * written out in Vietnamese and short elsewhere. An unreadable value is shown as sent.
 */
export function creditDate(iso: string, locale = 'en'): string {
  const at = Date.parse(iso);
  return Number.isNaN(at)
    ? iso
    : new Intl.DateTimeFormat(locale, {
        month: locale === 'vi' ? 'long' : 'short',
        day: 'numeric',
        year: 'numeric',
      }).format(at);
}

/**
 * Which of web's two worded usage headings a day takes — today or yesterday in local
 * time — or null for a day written as its date.
 */
export function usageDayWord(iso: string, now: Date = new Date()): 'today' | 'yesterday' | null {
  const then = new Date(iso);
  if (Number.isNaN(then.getTime())) return null;
  const start = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const ago = Math.round((start(now) - start(then)) / 86_400_000);
  return ago === 0 ? 'today' : ago === 1 ? 'yesterday' : null;
}

/**
 * A part's whole-number share of the balance for the credit bars, as web draws them:
 * 0 when there is nothing to divide, never above 100.
 */
export function creditShare(part: number, whole: number): number {
  if (!(whole > 0) || !(part > 0)) return 0;
  return Math.min(100, Math.round((part / whole) * 100));
}

/**
 * Whether a checkout went through, read from the balance before and after it: more
 * credits, or Pro where there was none. The phone's in-app browser says only that it
 * closed, not how, so this is what earns web's "Payment done" line.
 */
export function checkoutLanded(
  before: { totalCredits: number; plan: string },
  after: { totalCredits: number; plan: string },
): boolean {
  return (
    after.totalCredits > before.totalCredits || (after.plan === 'pro' && before.plan !== 'pro')
  );
}
