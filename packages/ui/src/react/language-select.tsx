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
import { cn } from '../lib/utils.js';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './select.js';

/**
 * A language by its English interface name — "Vietnamese", "Chinese" — which is what
 * the extension popup, the one caller without a dictionary, shows. Web passes the
 * reader's locale's names instead (`apps/web/src/i18n/language-pair-labels.ts`).
 *
 * A name the reader recognises in their own interface language beats the language's
 * name for itself: "简体中文" in a Vietnamese or English interface is a word most
 * readers cannot read, on the control that decides what they will hear.
 */
const englishLabel = (code: LanguageCode) => LANGUAGES[code].label;

/** What one side of a pair can hold: a language, or — on the source side only — "detect it". */
type SourceChoice = LanguageCode | typeof AUTO_DETECT;

/**
 * The pair after picking `code` on one `side`.
 *
 * Picking, on one side, the language the OTHER side already holds swaps the pair —
 * the reader asked for that language there, and the only pair with it there and no
 * repeat is the reverse. So no caller can produce a pair of one language, and every surface that
 * picks a language (the web language-pair picker, the `/translate` panel headers) answers a
 * collision the same way because it calls this one function.
 *
 * An undeclared source cannot be reversed — "detect" is never a translation — so a
 * collision against one keeps the language where it was picked and gives the
 * translation side the first other registry language instead. Picking "detect"
 * itself never collides: no target can hold it.
 */
export function pairAfterPick(
  pair: LanguagePair,
  side: 'source' | 'target',
  code: LanguageCode,
): LanguagePair;
export function pairAfterPick(
  pair: SessionLanguagePair,
  side: 'source',
  code: SourceChoice,
): SessionLanguagePair;
export function pairAfterPick(
  pair: SessionLanguagePair,
  side: 'target',
  code: LanguageCode,
): SessionLanguagePair;
export function pairAfterPick(
  pair: SessionLanguagePair,
  side: 'source' | 'target',
  code: SourceChoice,
): SessionLanguagePair {
  const { source, target } = pair;
  const kept = side === 'source' ? source : target;
  const other = side === 'source' ? target : source;
  if (code === kept) return pair;
  if (code === AUTO_DETECT) return { source: AUTO_DETECT, target };
  if (code === other) {
    if (source !== AUTO_DETECT) return reversePair(languagePairOf(source, target));
    // Only the source side can collide with a detect pair's target.
    return languagePairOf(code, LANGUAGE_CODES.find((language) => language !== code) ?? target);
  }
  return side === 'source' ? { source: code, target } : { source, target: code };
}

/**
 * The "detect it" entry a source picker may lead with.
 *
 * Opt-in, and only where the caller's pair can hold an undeclared source. Which
 * surfaces offer it, and when, is the caller's call — this component cannot know
 * whether the session it configures can identify a turn.
 */
export interface DetectOption {
  label: string;
  /**
   * What the closed trigger shows while detect is chosen, when `label` is too
   * long for it. The list always shows `label`. For the 320 px extension popup,
   * where a field holds about ten characters.
   */
  short?: string;
}

/**
 * Languages listed but not pickable, and why.
 *
 * Listed rather than left out, because a missing language reads as one the
 * product does not have; a disabled one with its reason says the product has it
 * and this use of it is what is missing — Chinese on the two-way page, which the
 * shipped turn identification cannot tell apart from the other two.
 */
export interface UnavailableLanguages {
  codes: readonly LanguageCode[];
  reason: string;
}

interface LanguageSelectProps<V extends SourceChoice> {
  value: V;
  onPick: (code: V) => void;
  /** The accessible name: which side this is ("Source", "Translation"). */
  label: string;
  languages?: readonly LanguageCode[];
  disabled?: boolean;
  nameLanguage?: (code: LanguageCode) => string;
  size?: 'sm' | 'default';
  className?: string;
  /**
   * Lead the list with "detect it" (value `'detect'`). Typed so it can only be
   * passed where `onPick` accepts that value.
   */
  detectOption?: typeof AUTO_DETECT extends V ? DetectOption : never;
  unavailable?: UnavailableLanguages;
}

/**
 * One side of the pair: a select over the registry's languages.
 *
 * The shadcn `Select` as `packages/ui` skins it — a field, not a button, so it spends
 * no accent. `min-w-0` lets it shrink inside the 320px popup instead of widening it;
 * the value line-clamps.
 */
export function LanguageSelect<V extends SourceChoice = LanguageCode>({
  value,
  onPick,
  label,
  languages = LANGUAGE_CODES,
  disabled,
  nameLanguage = englishLabel,
  size = 'default',
  className,
  detectOption,
  unavailable,
}: LanguageSelectProps<V>) {
  return (
    <Select value={value} onValueChange={(code) => onPick(code as V)} disabled={disabled}>
      <SelectTrigger aria-label={label} size={size} className={cn('min-w-0', className)}>
        <SelectValue>
          {value === AUTO_DETECT && detectOption?.short ? detectOption.short : undefined}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        {detectOption ? <SelectItem value={AUTO_DETECT}>{detectOption.label}</SelectItem> : null}
        {languages.map((code) =>
          unavailable?.codes.includes(code) ? (
            // Never the selected value, so the reason never reaches the trigger:
            // it is said only here, beside the name it qualifies.
            <SelectItem key={code} value={code} disabled>
              {nameLanguage(code)} <span className="text-hint">{unavailable.reason}</span>
            </SelectItem>
          ) : (
            <SelectItem key={code} value={code}>
              {nameLanguage(code)}
            </SelectItem>
          ),
        )}
      </SelectContent>
    </Select>
  );
}
