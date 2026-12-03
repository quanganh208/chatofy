import type { SegmentedOption } from '@chatofy/ui/react';
import type { LanguageCode, VoiceGender } from '@chatofy/types';
import { t } from '../i18n';

/**
 * The words the extension's pages say for the choices they share.
 *
 * The compositions in `@chatofy/ui` default to English and take their words as
 * props, so each surface passes its own. The language rows themselves are the
 * extension's own `SpeakerLanguagePicker`, which reads its words here too.
 */

/*
 * Functions, not constants: a value built at module load would keep the words
 * of whatever language was current then, and the interface language can change
 * while a page is open.
 */

/** A language in the reader's interface language, as web names it. */
export const languageName = (code: LanguageCode): string => t(`common.languageName.${code}`);

/** Two named things, so both are shown rather than hidden behind a trigger. */
export function voiceOptions(): ReadonlyArray<SegmentedOption<VoiceGender>> {
  return [
    { value: 'female', label: t('extension.settings.voiceFemale') },
    { value: 'male', label: t('extension.settings.voiceMale') },
  ];
}
