// Which interface language the app reads in, decided apart from React and storage
// so it is checkable without a device.

import type { Locale } from '@chatofy/i18n';

const SUPPORTED: readonly Locale[] = ['en', 'vi', 'zh'];

/**
 * A stored or reported language tag as one of the app's locales, or `null`.
 *
 * Takes the primary subtag only — `vi-VN`, `zh-Hans-CN` and `zh_TW` all count — because
 * the dictionaries are per language, not per region. Chinese is Simplified only; a
 * Traditional reader still gets the closest one there is, rather than English.
 */
export function asLocale(raw: string | null | undefined): Locale | null {
  if (!raw) return null;
  const primary = raw.trim().toLowerCase().split(/[-_]/)[0];
  return (SUPPORTED as readonly string[]).includes(primary) ? (primary as Locale) : null;
}

export interface LocaleSources {
  /**
   * The account's `User.locale`: what web and this app both write when the reader
   * picks a language. Absent when signed out.
   */
  account?: string | null;
  /** The locale this phone last applied, read before the account answers. */
  remembered?: string | null;
  /** The phone's own languages, most preferred first. */
  device?: readonly (string | null | undefined)[];
}

/**
 * The account first, because it is the reader's choice and follows them between
 * devices. Then what this phone last showed, so a cold start does not flash another
 * language while the account loads. Then the phone's language, for someone who has
 * never chosen. English last, as on web.
 */
export function resolveLocale({ account, remembered, device = [] }: LocaleSources): Locale {
  return (
    asLocale(account) ??
    asLocale(remembered) ??
    device.map(asLocale).find((locale): locale is Locale => locale !== null) ??
    'en'
  );
}
