import type { LanguagePairLabels, SegmentedOption } from '@chatofy/ui/react';
import { canAutoDetectInto, type LanguageCode, type VoiceGender } from '@chatofy/types';
import { languageNameInSentence } from '@chatofy/i18n';
import { locale, t } from '../i18n';

/**
 * The words the shared pickers say on the extension's pages.
 *
 * The compositions in `@chatofy/ui` default to English and take their words as
 * props, so each surface passes its own. The settings page and the welcome page's
 * defaults step pick the same two things, and the popup the same pair, so they
 * say them in one place.
 */

/*
 * Functions, not constants: a value built at module load would keep the words
 * of whatever language was current then, and the interface language can change
 * while a page is open.
 */

/** The language pair picker's words; the language names are `common.languageName.*`. */
export function pairLabels(): LanguagePairLabels {
  return {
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
}

/**
 * The picker's "Auto-detect" source entry, offered only where the server can
 * identify the spoken language into the chosen target (the same rule web's
 * one-way pickers use), so the three surfaces never disagree on when it shows.
 */
export const detectOption = (target: LanguageCode): { label: string } | undefined =>
  canAutoDetectInto(target) ? { label: t('extension.languagePair.autoDetect') } : undefined;

/** A language in the reader's interface language, as web names it. */
export const languageName = (code: LanguageCode): string => t(`common.languageName.${code}`);

/** Two named things, so both are shown rather than hidden behind a trigger. */
export function voiceOptions(): ReadonlyArray<SegmentedOption<VoiceGender>> {
  return [
    { value: 'female', label: t('extension.settings.voiceFemale') },
    { value: 'male', label: t('extension.settings.voiceMale') },
  ];
}
