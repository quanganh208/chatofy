/**
 * The conversation as the translate screen draws it: web's display blocks
 * (`conversation-transcript.tsx`), derived from the shared reducer's state by the same
 * functions — grouped turns, the speaker a block names and on whose authority, the time
 * it began, the words as spoken (repaired, and raw beside them), and the translation
 * picked per block from the language it was spoken in.
 *
 * Pure, so the rules are tested without rendering.
 */

import {
  displayGroupOffsetMs,
  groupIsRepaired,
  groupRawSourceText,
  groupSourceText,
  groupTranslation,
  groupTurnsForDisplay,
  speakerFor,
  turnTargetLanguage,
  type AttributionOrigin,
  type LiveTurn,
  type PauseInterval,
  type SessionSpeaker,
  type TurnKeyedTranscript,
} from '@chatofy/realtime-client';
import type { LanguageCode, SessionLanguageMode, SessionLanguagePair } from '@chatofy/types';
import { mediaOffset } from './elapsed-time.ts';

export interface TranscriptBlock {
  key: string;
  /** Every turn in the block; attributing the block writes all of them. */
  sessionIds: string[];
  speaker: SessionSpeaker | null;
  origin: AttributionOrigin;
  /** Position in the recording, ms; null when there is no time to show. */
  atMs: number | null;
  /** The languages the block was spoken in. */
  languages: LanguageCode[];
  /** The server identified the language per turn, so the block names it. */
  tagged: boolean;
  sourceText: string;
  rawSourceText: string;
  /** The shown words differ from what the recogniser heard. */
  repaired: boolean;
  /** The translation, or the words themselves when they were already in the target. */
  targetText: string;
  /** Spoken in the language it would be translated into: one line says it all. */
  inTarget: boolean;
  /** Some turn of the block was never read aloud. */
  unheard: boolean;
}

export interface LiveLine {
  key: string;
  sourceText: string;
  translation: string;
  language: LanguageCode | undefined;
}

export type TranscriptState = Pick<
  TurnKeyedTranscript,
  | 'turns'
  | 'captures'
  | 'attributions'
  | 'speakers'
  | 'displays'
  | 'unheard'
  | 'languageModes'
  | 'blockTranslations'
>;

export interface BlockTiming {
  /** The conversation's start, epoch ms; null before the first start. */
  startedAtMs: number | null;
  /** Every pause: positions leave them out, as the recording does. */
  pauses: readonly PauseInterval[];
  /** Where the recording began relative to the conversation. */
  audioOffsetMs: number | null;
  showTime: boolean;
}

const identified = (mode: SessionLanguageMode | undefined) =>
  mode === 'two-way' || mode === 'detect';

/** The origins a block's chip speaks for, most authoritative first. */
const ORIGIN_ORDER = ['confirmed', 'suggested', 'pending'] as const;

export function transcriptBlocks(
  state: TranscriptState,
  pair: SessionLanguagePair,
  timing: BlockTiming,
): TranscriptBlock[] {
  const groups = groupTurnsForDisplay(state.turns, state.captures, state.attributions);
  return groups.map((group) => {
    // The chip speaks for the block's most authoritative attribution, so one confirmed
    // turn among suggestions is what the block says.
    const chipSessionId =
      ORIGIN_ORDER.map((origin) =>
        group.sessionIds.find((sessionId) => state.attributions[sessionId]?.origin === origin),
      ).find((sessionId) => sessionId !== undefined) ?? group.sessionIds[0]!;
    const spoken = group.turns[0]!.sourceLanguages;
    const translationLanguage = turnTargetLanguage(spoken, pair);
    const inTarget = spoken.length === 1 && spoken[0] === translationLanguage;
    const sourceText = groupSourceText(group, state.displays, state.blockTranslations);
    const atMs =
      !timing.showTime || timing.startedAtMs === null
        ? null
        : mediaOffset(
            displayGroupOffsetMs(group, state.captures, timing.startedAtMs, timing.pauses),
            timing.audioOffsetMs,
          );
    return {
      key: group.key,
      sessionIds: group.sessionIds,
      speaker: speakerFor(state.speakers, state.attributions, chipSessionId),
      origin: state.attributions[chipSessionId]?.origin ?? 'fallback',
      atMs,
      languages: spoken,
      tagged: identified(state.languageModes[group.sessionIds[0]!]),
      sourceText,
      rawSourceText: groupRawSourceText(group),
      repaired: groupIsRepaired(group, state.displays, state.blockTranslations),
      targetText: inTarget
        ? sourceText
        : groupTranslation(group, translationLanguage, state.blockTranslations),
      inTarget,
      unheard: group.sessionIds.some((sessionId) => state.unheard[sessionId] !== undefined),
    };
  });
}

/** The turns still being spoken, minus any whose finished block already exists. */
export function liveLines(
  liveTurns: readonly ({ sessionId: string } & LiveTurn)[],
  finishedSessionIds: ReadonlySet<string>,
): LiveLine[] {
  return liveTurns
    .filter((turn) => !finishedSessionIds.has(turn.sessionId))
    .filter((turn) => turn.text.length > 0 || turn.translation.length > 0)
    .map((turn) => ({
      key: turn.sessionId,
      sourceText: turn.text,
      translation: turn.translation,
      language: turn.language,
    }));
}

/** The side of the conversation a view draws: both lines, or one pane's. */
export type TranscriptSide = 'both' | 'source' | 'target';

/** Which live lines a side has something to show for. */
export function visibleLiveLines(lines: readonly LiveLine[], side: TranscriptSide): LiveLine[] {
  const showsSource = side !== 'target';
  const showsTarget = side !== 'source';
  return lines.filter(
    (line) => (showsSource && line.sourceText) || (showsTarget && line.translation),
  );
}

/** Rows in reading order: oldest first like a chat, or turned over, the live lines first. */
export function orderedRows<T>(
  blocks: readonly T[],
  live: readonly T[],
  newestFirst: boolean,
): T[] {
  return newestFirst ? [...live].reverse().concat([...blocks].reverse()) : [...blocks, ...live];
}
