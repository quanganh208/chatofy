import {
  DEFAULT_LOCALE,
  createTranslator,
  en,
  htmlLang,
  localeFromHtmlLang,
  vi,
  zh,
  type Locale,
  type MessageKey,
  type Messages,
  type Translate,
} from '@chatofy/i18n';

/**
 * The extension's words, in the account's language.
 *
 * Signed in, that is `locale` on `/auth/me`, the value web's language switcher
 * writes, so a reader who picks Vietnamese on either side gets it on both. Signed
 * out there is no account to ask, and `navigator.languages` answers. Where the
 * account's answer is kept, and how each context reads it before it renders, is
 * `account-locale.ts`; this module only holds the language in force.
 *
 * Nothing here touches `chrome.storage`, because the offscreen document imports
 * it and has none: the worker hands that document the language in `begin`
 * instead, and {@link applyLocale} sets it.
 *
 * `t` is a stable function over a swappable translator, and `locale` and
 * `intlLocale` are live bindings, so a module that imported them sees the language
 * in force now rather than the one at its load.
 */

/** `Messages`, not `typeof en`, so Vietnamese is not required to say "Start". */
const DICTIONARIES: Record<Locale, Messages> = { en, vi, zh };

/**
 * The first of the reader's preferred languages this product ships, by primary
 * subtag — `vi-VN` is Vietnamese, any `zh-*` is the Simplified Chinese we have.
 */
export function negotiateLocale(languages: readonly string[]): Locale {
  for (const tag of languages) {
    const locale = localeFromHtmlLang(tag.toLowerCase());
    if (locale) return locale;
  }
  return DEFAULT_LOCALE;
}

function browserLanguages(): readonly string[] {
  if (typeof navigator === 'undefined') return [];
  if (navigator.languages?.length) return navigator.languages;
  return navigator.language ? [navigator.language] : [];
}

/** The browser's answer, which is the whole answer while signed out. */
export function browserLocale(): Locale {
  return negotiateLocale(browserLanguages());
}

const initial = browserLocale();
let translator: Translate = createTranslator(DICTIONARIES[initial]);

/** The language in force in this context now. */
export let locale: Locale = initial;

/** The BCP-47 tag for `Intl.*` and a document's `lang`. */
export let intlLocale: string = htmlLang(initial);

export const t: Translate = (key, vars) => translator(key, vars);

/** Make `next` the language every later `t` call answers in. */
export function applyLocale(next: Locale): void {
  if (next === locale) return;
  locale = next;
  intlLocale = htmlLang(next);
  translator = createTranslator(DICTIONARIES[next]);
}

/** Whether a string from markup names a key, so `data-i18n` cannot smuggle one in. */
export function isMessageKey(value: string | undefined): value is MessageKey {
  return value !== undefined && Object.hasOwn(en, value);
}

/**
 * Fills every `[data-i18n]` element's text from the dictionary and sets `lang`.
 *
 * For the parts of a page that live in static HTML on purpose — the recording
 * notice must render even if no script runs — so the English written there stays
 * as the no-script fallback and this replaces it the moment a script does run.
 * Text only, never markup: an element with inline children is split into one
 * keyed span per fragment instead.
 */
export function localizeDocument(root: Document = document): void {
  root.documentElement.lang = intlLocale;
  for (const node of root.querySelectorAll<HTMLElement>('[data-i18n]')) {
    const key = node.dataset.i18n;
    if (isMessageKey(key)) node.textContent = t(key);
  }
}
