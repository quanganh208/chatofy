import type { LanguagePairLabels, SegmentedOption } from '@chatofy/ui/react';
import type { LanguageCode, VoiceGender } from '@chatofy/types';
import { languageNameInSentence } from '@chatofy/i18n';
import { locale, t } from '../i18n';

/**
 * The words the shared pickers say on the extension's pages.
 *
 * The compositions in `@chatofy/ui` default to English and take their words as
 * props, so each surface passes its own. The settings page and the welcome page's
 * defaults step pick the same two things, so they say them in one place.
 */

/** The language pair picker's words; the language names are `common.languageName.*`. */
export const PAIR_LABELS: LanguagePairLabels = {
  pair: t('extension.languagePair.label'),
  source: t('extension.languagePair.source'),
  translation: t('extension.languagePair.translation'),
  // The picker hands over its standalone names; mid-sentence Vietnamese writes them in lower case.
  swap: (from, to) =>
    t('extension.languagePair.swap', {
      from: languageNameInSentence(locale, from),
      to: languageNameInSentence(locale, to),
    }),
};

/** A language in the reader's interface language, as web names it. */
export const languageName = (code: LanguageCode): string => t(`common.languageName.${code}`);

/** Two named things, so both are shown rather than hidden behind a trigger. */
export const VOICE_OPTIONS: ReadonlyArray<SegmentedOption<VoiceGender>> = [
  { value: 'female', label: t('extension.settings.voiceFemale') },
  { value: 'male', label: t('extension.settings.voiceMale') },
];
