/**
 * Which gain stages a running conversation must move after the account's voice
 * volumes change — web's `cascade-panel.tsx` volume effect as a pure step.
 *
 * A stage reads its language's volume once, when it is built, so a volume changed
 * mid-conversation (on the Translate voice sheet or in Settings › Translation, both
 * of which write the same preferences document) is heard only if it is pushed to the
 * stage. The untagged stage — a one-way turn's frames — speaks the one-way target,
 * so the target's change moves it too.
 */

import { LANGUAGE_CODES, type LanguageCode } from '@chatofy/types';

export type LanguageVolumes = Readonly<Record<LanguageCode, number>>;

/** One `setVolume` call; no `language` is the untagged stage. */
export interface VolumePush {
  volume: number;
  language?: LanguageCode;
}

export function volumesOf(volumeFor: (language: LanguageCode) => number): LanguageVolumes {
  // Filled for every code on the next line, so the record is complete when returned.
  const volumes = {} as Record<LanguageCode, number>;
  for (const language of LANGUAGE_CODES) volumes[language] = volumeFor(language);
  return volumes;
}

/** The pushes that bring the stages from `before` to `after`; none when nothing moved. */
export function volumePushes(
  before: LanguageVolumes,
  after: LanguageVolumes,
  oneWayTarget: LanguageCode,
): VolumePush[] {
  const pushes: VolumePush[] = [];
  for (const language of LANGUAGE_CODES) {
    const volume = after[language];
    if (before[language] === volume) continue;
    pushes.push({ volume, language });
    if (language === oneWayTarget) pushes.push({ volume });
  }
  return pushes;
}
