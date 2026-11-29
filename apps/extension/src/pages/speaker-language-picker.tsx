import type { ReactNode } from 'react';
import { Button, LanguageSelect, cn } from '@chatofy/ui/react';
import { languageNameForSentence } from '@chatofy/i18n';
import { AUTO_DETECT, type SessionLanguagePair } from '@chatofy/types';
import { locale, t } from '../i18n';
import {
  canDetectOtherFor,
  directionLinesOf,
  speakersOf,
  swappedSpeakers,
  withMyLanguage,
  withOtherLanguage,
  type OtherSpeech,
} from '../speaker-languages';
import { languageName } from './capture-choice-labels';

/**
 * The call's languages, asked by who speaks them: "You speak" and "They speak",
 * a swap between the two, then both directions spelled out underneath.
 *
 * Extension-local rather than the shared `LanguagePairPicker`, whose "Source" and
 * "Translation" never said whose speech each side was. It stores the same pair
 * (`speaker-languages.ts` maps one onto the other), so nothing reading the
 * account changes. The selects are fields and the swap an outline, so the
 * picker spends no accent on any screen it is put on.
 *
 * The popup, Settings › Translation and the welcome page's defaults step all use
 * it; the welcome page asks its two questions in place of the row labels.
 */
export function SpeakerLanguagePicker({
  pair,
  outbound,
  disabled = false,
  onChange,
  labels,
  stacked = false,
  size = 'default',
  note,
  className,
}: {
  pair: SessionLanguagePair;
  /** Whether the user's own speech is translated: the second line says so either way. */
  outbound: boolean;
  disabled?: boolean;
  onChange: (pair: SessionLanguagePair) => void;
  /** The two row labels; "You speak" and "They speak" unless a page asks them as questions. */
  labels?: { me: string; other: string };
  /**
   * Each label above its field rather than beside it: for labels asked as
   * questions, which beside a field leave it no room on a phone.
   */
  stacked?: boolean;
  /** The fields' height: `sm` in the popup, which has no height to spare and never scrolls. */
  size?: 'sm' | 'default';
  /** One line between the rows and the directions, such as where the pair came from. */
  note?: ReactNode;
  className?: string;
}) {
  const { me, other } = speakersOf(pair);
  const meLabel = labels?.me ?? t('extension.languagePair.me');
  const otherLabel = labels?.other ?? t('extension.languagePair.other');
  const swapped = swappedSpeakers(pair);
  // Beside each other, a row is two cells of the parent grid; stacked, one cell.
  const row = stacked ? 'flex min-w-0 flex-col gap-1.5' : 'contents';
  const lines = directionLinesOf(pair, outbound, t, locale);
  const inSentence = (code: OtherSpeech) =>
    code === AUTO_DETECT
      ? t('extension.languagePair.autoDetect')
      : languageNameForSentence(t, locale, code);

  return (
    <div
      role="group"
      aria-label={t('extension.languagePair.label')}
      className={cn('flex min-w-0 flex-col gap-2', className)}
    >
      <div
        className={cn(
          'grid items-center gap-x-2.5 gap-y-2',
          stacked
            ? 'grid-cols-[minmax(0,1fr)_auto] gap-y-3'
            : 'grid-cols-[auto_minmax(0,1fr)_auto]',
        )}
      >
        <div className={row}>
          <span className="text-foreground text-body font-medium">{meLabel}</span>
          <LanguageSelect
            value={me}
            onPick={(code) => onChange(withMyLanguage(pair, code))}
            label={meLabel}
            disabled={disabled}
            nameLanguage={languageName}
            size={size}
            className="w-full gap-1 px-2.5"
          />
        </div>
        <Button
          id="swap-speakers"
          variant="outline"
          size="icon"
          disabled={disabled || swapped === undefined}
          onClick={() => {
            if (swapped) onChange(swapped);
          }}
          aria-label={
            swapped
              ? t('extension.languagePair.swapSpeakers', {
                  me: inSentence(swapped.target),
                  other: inSentence(swapped.source),
                })
              : t('extension.languagePair.swapUnavailable')
          }
          // Beside both rows, centred between them: it trades what they hold.
          className={cn(
            'text-prose hover:text-foreground disabled:hover:text-inherit row-span-2 row-start-1 size-auto self-center rounded-full p-2',
            stacked ? 'col-start-2 mt-6' : 'col-start-3',
          )}
        >
          <SwapVerticalIcon />
        </Button>
        <div className={row}>
          <span className="text-foreground text-body font-medium">{otherLabel}</span>
          <LanguageSelect<OtherSpeech>
            value={other}
            onPick={(code) => onChange(withOtherLanguage(pair, code))}
            label={otherLabel}
            disabled={disabled}
            nameLanguage={languageName}
            size={size}
            className="w-full gap-1 px-2.5"
            detectOption={
              canDetectOtherFor(me) ? { label: t('extension.languagePair.autoDetect') } : undefined
            }
          />
        </div>
      </div>
      {/* The note, then both ways in words: which way the others are read, and
          whether the user is heard translated. Readouts, so muted and small,
          and one block, so the popup spends no gap between them. */}
      <div className="text-muted-foreground text-hint flex flex-col gap-0.5">
        {note}
        <ul
          aria-label={t('extension.languagePair.directions')}
          className="m-0 flex list-none flex-col gap-0.5 p-0"
        >
          <li id="direction-inbound">{lines.inbound}</li>
          <li id="direction-outbound" data-on={outbound ? 'true' : 'false'}>
            {lines.outbound}
          </li>
        </ul>
      </div>
    </div>
  );
}

/** Two arrows, up and down. Inline: the extension carries no icon library. */
function SwapVerticalIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="14"
      height="14"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m21 16-4 4-4-4" />
      <path d="M17 20V4" />
      <path d="m3 8 4-4 4 4" />
      <path d="M7 4v16" />
    </svg>
  );
}
