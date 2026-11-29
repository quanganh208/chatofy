import { languageNameForSentence, type Locale, type Translate } from '@chatofy/i18n';
import {
  AUTO_DETECT,
  LANGUAGE_CODES,
  canAutoDetectInto,
  defaultUserPreferences,
  languagePairOf,
  representablePair,
  reversePair,
  turnCandidates,
  type LanguageCode,
  type SessionLanguagePair,
} from '@chatofy/types';
import { outboundPairOf } from './outbound-language-pair';

/**
 * The meeting's language pair, said by who speaks what.
 *
 * The account stores one pair for the extension, `{ source, target }`, read the
 * way the meeting audio flows: the OTHER people speak `source`, and the user reads
 * it in `target`. The user's own speech runs the other way (`outboundPairOf`).
 * "Source" and "target" never told the reader whose speech was whose, so every
 * extension surface now asks two questions instead — what do you speak, what do
 * they speak — and this module maps them onto the stored pair and back.
 *
 * Nothing about the stored shape changes: "you speak X, they speak Y" IS
 * `{ source: Y, target: X }`, so web and mobile read the same document as before.
 * The user's side is always a concrete language (it is the target); the other
 * side may be "detect it" wherever `canAutoDetectInto` allows.
 *
 * Pure and free of React and of `chrome.*`, so the popup, the tab pages and the
 * in-call panel (a content script) can all import it.
 */

/** What the other side may be: a language, or "detect it" per turn. */
export type OtherSpeech = LanguageCode | typeof AUTO_DETECT;

export interface SpeakerLanguages {
  /** What the user speaks, which is also what they read the meeting in. */
  readonly me: LanguageCode;
  /** What the other people speak, or `'detect'`. */
  readonly other: OtherSpeech;
}

/** The stored pair, as who speaks what. */
export function speakersOf(pair: SessionLanguagePair): SpeakerLanguages {
  return { me: pair.target, other: pair.source };
}

/**
 * Who speaks what, as the pair to store. Through `representablePair`, so "detect"
 * beside a language it cannot be detected into becomes a declared language.
 */
export function pairOfSpeakers({ me, other }: SpeakerLanguages): SessionLanguagePair {
  return representablePair({ source: other, target: me });
}

/** The first registry language that is not `code`. */
function firstOtherThan(code: LanguageCode): LanguageCode {
  return LANGUAGE_CODES.find((language) => language !== code) ?? code;
}

/**
 * The pair after the user says they speak `me`.
 *
 * Picking the language the other side already holds swaps the two, because that
 * is the only pair with it on the user's side and no repeat.
 */
export function withMyLanguage(pair: SessionLanguagePair, me: LanguageCode): SessionLanguagePair {
  if (me === pair.target) return pair;
  if (me === pair.source) return reversePair(languagePairOf(pair.source, pair.target));
  return representablePair({ source: pair.source, target: me });
}

/**
 * The pair after the user says the others speak `other`.
 *
 * A collision with the user's own language swaps, as {@link withMyLanguage}
 * does. Against "detect" there is nothing to swap into the user's row, which
 * must stay a concrete language, so the user takes the first other one.
 */
export function withOtherLanguage(
  pair: SessionLanguagePair,
  other: OtherSpeech,
): SessionLanguagePair {
  if (other === pair.source) return pair;
  if (other === AUTO_DETECT) return representablePair({ source: AUTO_DETECT, target: pair.target });
  if (other !== pair.target) return { source: other, target: pair.target };
  if (pair.source !== AUTO_DETECT) return reversePair(languagePairOf(pair.source, pair.target));
  return { source: other, target: firstOtherThan(other) };
}

/** Swap the two sides. Undefined when the other side is "detect": there is no language to swap. */
export function swappedSpeakers(pair: SessionLanguagePair): SessionLanguagePair | undefined {
  if (pair.source === AUTO_DETECT) return undefined;
  return reversePair(languagePairOf(pair.source, pair.target));
}

/** Whether the other side may be "detect it" while the user speaks `me`. */
export const canDetectOtherFor = (me: LanguageCode): boolean => canAutoDetectInto(me);

/**
 * The guess for an account that has never chosen a pair: the user speaks the
 * language their interface is in, and the others the other identifiable
 * language — Vietnamese for an English reader, English for anyone else.
 *
 * Read from `defaultUserPreferences`, the document the server hands a new
 * account in `locale`, so a signed-out first run and the first sync agree and
 * the picker never flips once the account answers.
 */
export function firstRunPair(locale: Locale): SessionLanguagePair {
  return defaultUserPreferences(locale).pairs.extension;
}

/** Both ways a call is translated, as data: what the two lines say. */
export interface CallDirections {
  /** The others' speech: what it may be in, and what the user reads it in. */
  inbound: { heard: readonly LanguageCode[]; read: LanguageCode };
  /** The user's speech: what they speak, what the others hear, and whether it is on. */
  outbound: { spoken: LanguageCode; heard: LanguageCode; on: boolean };
}

/**
 * Both directions for this pair. With "detect", the others may speak any
 * identifiable language, and the user is taken to speak what they read — the
 * same rule the outbound leg starts on (`outboundPairOf`).
 */
export function callDirectionsOf(pair: SessionLanguagePair, outboundOn: boolean): CallDirections {
  const outbound = outboundPairOf(pair);
  return {
    inbound: { heard: turnCandidates(pair, false), read: pair.target },
    outbound: { spoken: outbound.source, heard: outbound.target, on: outboundOn },
  };
}

/** The two lines, in the interface language. */
export interface DirectionLines {
  inbound: string;
  outbound: string;
}

/**
 * "They speak English → you read Vietnamese" and "You speak Vietnamese → they
 * hear English" (or, with the user's leg off, that they hear the user as is).
 *
 * `t` and `locale` are parameters so this stays pure: the content script and the
 * pages each pass the translator in force.
 */
export function directionLinesOf(
  pair: SessionLanguagePair,
  outboundOn: boolean,
  t: Translate,
  locale: Locale,
): DirectionLines {
  const { inbound, outbound } = callDirectionsOf(pair, outboundOn);
  const name = (code: LanguageCode) => languageNameForSentence(t, locale, code);
  const heard = inbound.heard
    .map(name)
    .reduce((first, second) => t('extension.languagePair.either', { first, second }));
  return {
    inbound: t('extension.languagePair.inbound', { from: heard, to: name(inbound.read) }),
    outbound: outbound.on
      ? t('extension.languagePair.outboundOn', {
          from: name(outbound.spoken),
          to: name(outbound.heard),
        })
      : t('extension.languagePair.outboundOff', { from: name(outbound.spoken) }),
  };
}

/**
 * Both directions on one short line, for the in-call panel: "Them: EN → VI ·
 * You: VI → EN", or "You: not translated" while the user's leg is off. Short
 * language names (`web.languageShort.*`), because the line has to fit a panel
 * 300 px wide over a call; {@link directionLinesOf} is the full sentence.
 */
export function compactDirectionsOf(
  pair: SessionLanguagePair,
  outboundOn: boolean,
  t: Translate,
): string {
  const { inbound, outbound } = callDirectionsOf(pair, outboundOn);
  const short = (code: LanguageCode) => t(`web.languageShort.${code}`);
  const heard = inbound.heard
    .map(short)
    .reduce((first, second) => t('extension.languagePair.either', { first, second }));
  const them = t('extension.overlay.directionThem', { from: heard, to: short(inbound.read) });
  const me = outbound.on
    ? t('extension.overlay.directionMe', {
        from: short(outbound.spoken),
        to: short(outbound.heard),
      })
    : t('extension.overlay.directionMeOff');
  return `${them} · ${me}`;
}

/** "You speak Vietnamese, they speak English": the pair in one phrase, for a menu or a name. */
export function speakerSummaryOf(pair: SessionLanguagePair, t: Translate, locale: Locale): string {
  const { me } = speakersOf(pair);
  const name = (code: LanguageCode) => languageNameForSentence(t, locale, code);
  // Auto-detect is said as the languages it hears ("Vietnamese or English"), the
  // way the direction lines say it, never as "they speak Auto-detect".
  const other = callDirectionsOf(pair, false)
    .inbound.heard.map(name)
    .reduce((first, second) => t('extension.languagePair.either', { first, second }));
  return t('extension.languagePair.summary', { me: name(me), other });
}
