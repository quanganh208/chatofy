import {
  AUTO_DETECT,
  DEFAULT_LANGUAGE_PAIR,
  IDENTIFIABLE_LANGUAGES,
  representablePair,
  reversePair,
  type LanguageCode,
  type LanguagePair,
  type SessionLanguagePair,
} from '@chatofy/types';

/**
 * Which way the USER's own speech is translated, given the meeting's pair.
 *
 * A declared pair runs backwards: the meeting is read en→vi, so the user speaks
 * Vietnamese and is heard in English. An auto-detected meeting has no source to
 * reverse, so the user is taken to speak the language they read (the target) and
 * is heard in the other identifiable language — vi into en, en into vi. The
 * outbound leg is always declared: it is one person on one microphone, and
 * guessing their language per turn would only add a way to get it wrong.
 *
 * Never throws. A detect pair whose target cannot be auto-detected into (a value
 * written by some other client) falls back to the reverse of the pair this build
 * would show for it, so the user's leg still starts.
 */
export function outboundPairOf(pair: SessionLanguagePair): LanguagePair {
  if (pair.source !== AUTO_DETECT) return reversePair({ source: pair.source, target: pair.target });

  const other = IDENTIFIABLE_LANGUAGES.find((code) => code !== pair.target);
  if (IDENTIFIABLE_LANGUAGES.includes(pair.target) && other !== undefined) {
    return { source: pair.target, target: other };
  }

  const shown = representablePair(pair);
  const source: LanguageCode =
    shown.source === AUTO_DETECT ? DEFAULT_LANGUAGE_PAIR.source : shown.source;
  return reversePair({ source, target: shown.target });
}
