'use client';

import {
  AUTO_DETECT,
  LANGUAGES,
  LANGUAGE_CODES,
  languagePairOf,
  reversePair,
  type LanguageCode,
  type LanguagePair,
  type SessionLanguagePair,
} from '@chatofy/types';
import { ArrowLeftRight } from 'lucide-react';
import type { ReactNode } from 'react';
import {
  Button,
  LanguageSelect,
  cn,
  pairAfterPick,
  type DetectOption,
  type UnavailableLanguages,
} from '@chatofy/ui/react';

/**
 * The words this control says. Callers pass the reader's words
 * (`@/i18n/language-pair-labels`); the English defaults only keep the control usable
 * without a dictionary.
 *
 * `swap` takes the two language NAMES, because the accessible name has to say what
 * pressing it does — "swap" alone is a verb with no object.
 */
export interface LanguagePairLabels {
  pair: string;
  source: string;
  translation: string;
  swap: (from: string, to: string) => string;
}

const DEFAULT_LABELS: LanguagePairLabels = {
  pair: 'Languages',
  source: 'Source',
  translation: 'Translation',
  swap: (from, to) => `Swap languages — translate ${from} into ${to}`,
};

/**
 * A language by its English interface name — "Vietnamese", "Chinese" — which is what
 * the control falls back to when a caller passes no `nameLanguage`. Web passes the
 * reader's locale's names instead (`@/i18n/language-pair-labels`).
 *
 * A name the reader recognises in their own interface language beats the language's
 * name for itself: "简体中文" in a Vietnamese or English interface is a word most
 * readers cannot read, on the control that decides what they will hear.
 */
const englishLabel = (code: LanguageCode) => LANGUAGES[code].label;

/** What one side of a pair can hold: a language, or — on the source side only — "detect it". */
type SourceChoice = LanguageCode | typeof AUTO_DETECT;

interface LanguagePairPickerProps<P extends SessionLanguagePair> {
  value: P;
  disabled?: boolean;
  onChange: (pair: P) => void;
  labels?: LanguagePairLabels;
  /** Names the languages. Defaults to each language's English interface name. */
  nameLanguage?: (code: LanguageCode) => string;
  /** The languages offered on either side; the registry by default. */
  languages?: readonly LanguageCode[];
  /**
   * Lead the source side with "detect it". Only for a pair type that can hold
   * it; the swap is disabled while it is chosen, because there is no language
   * to swap it with.
   */
  detectOption?: typeof AUTO_DETECT extends P['source'] ? DetectOption : never;
  /** Listed on both sides but not pickable — see {@link UnavailableLanguages}. */
  unavailable?: UnavailableLanguages;
  /**
   * Always one side above the other, whatever the width. For a narrow surface
   * whose names do not fit two to a row: "Auto-detect" and "Tự nhận diện"
   * beside a target are cut off at any split of 288px.
   */
  stacked?: boolean;
}

/**
 * The language pair, as two languages to pick and a swap between them.
 *
 * It was a toggle of two readouts and one swap while the registry held two
 * languages: a picker on either side would have offered one alternative, which is
 * the swap. With three, each side is a real choice. The swap stays beside them,
 * because reversing the pair between turns is the common action and it is one press
 * instead of two selects. It is `outline`, and the selects are fields, so the control
 * spends no accent.
 *
 * Side by side from 18rem of its OWN width, stacked below it — a container query,
 * not a viewport one, because the same control sits in a wide settings row (side by side)
 * and in a padded card on a 375px phone (about 280px, where "Tiếng
 * Trung" was clipped). Stacked, the swap sits between the two and turns to point
 * up and down.
 */
export function LanguagePairPicker<P extends SessionLanguagePair = LanguagePair>({
  value,
  disabled,
  onChange,
  labels = DEFAULT_LABELS,
  nameLanguage = englishLabel,
  languages = LANGUAGE_CODES,
  detectOption,
  unavailable,
  stacked = false,
}: LanguagePairPickerProps<P>) {
  const { source, target } = value;
  // The one cast here, and it is sound: a pick only yields `'detect'` from the
  // detect entry, which `detectOption`'s type allows only when `P` can hold it.
  const change = (pair: SessionLanguagePair) => onChange(pair as P);
  const nameSource = (code: SourceChoice) =>
    code === AUTO_DETECT ? (detectOption?.label ?? code) : nameLanguage(code);

  return (
    <div className="@container flex flex-col gap-2">
      <span className="text-foreground text-body font-medium">{labels.pair}</span>
      <div className={cn('flex flex-col gap-2', !stacked && '@2xs:flex-row @2xs:items-end')}>
        <Side role={labels.source}>
          <LanguageSelect<SourceChoice>
            value={source}
            onPick={(code) => change(pairAfterPick(value, 'source', code))}
            label={labels.source}
            languages={languages}
            disabled={disabled}
            nameLanguage={nameLanguage}
            className={TIGHT}
            detectOption={detectOption}
            unavailable={unavailable}
          />
        </Side>
        <Button
          variant="outline"
          size="icon"
          disabled={disabled || source === AUTO_DETECT}
          onClick={() => {
            if (source !== AUTO_DETECT) change(reversePair(languagePairOf(source, target)));
          }}
          aria-label={labels.swap(nameLanguage(target), nameSource(source))}
          className={cn(
            'text-prose hover:text-foreground disabled:hover:text-inherit',
            // `size-auto` overrides the `icon` size deliberately: a round 34px swap,
            // centred on the 40px fields beside it — or between them, stacked.
            'size-auto shrink-0 self-center rounded-full p-2',
            !stacked && '@2xs:mb-[3px] @2xs:self-auto',
          )}
        >
          <ArrowLeftRight
            aria-hidden
            className={cn('size-3.5', stacked ? 'rotate-90' : '@max-2xs:rotate-90')}
          />
        </Button>
        <Side role={labels.translation}>
          <LanguageSelect
            value={target}
            onPick={(code) => change(pairAfterPick(value, 'target', code))}
            label={labels.translation}
            languages={languages}
            disabled={disabled}
            nameLanguage={nameLanguage}
            className={TIGHT}
            unavailable={unavailable}
          />
        </Side>
      </div>
    </div>
  );
}

/** Full width, with the field's padding and chevron gap trimmed so a name fits at 320px. */
const TIGHT = 'w-full gap-1 px-2.5';

function Side({ role, children }: { role: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1">
      <span aria-hidden className="text-muted-foreground text-hint">
        {role}
      </span>
      {children}
    </div>
  );
}
