/**
 * What the translate screen draws, derived from the conversation and the reader's
 * settings: the transcript's blocks and live lines, the two reading styles (page and
 * captions), the caption line, and which languages the voice sheet edits.
 *
 * Two pairs are in play. The transcript is read against the pair the conversation on
 * screen STARTED with, which outlives a stop so the finished conversation still reads
 * right. Everything about the NEXT start — the voice sheet's languages, the volume a
 * stage opens at — follows the picker's pair while nothing runs, and the running
 * conversation's while one does; a stopped conversation's pair never leaks into either.
 *
 * Derived values are memoised on their inputs: a status or level change must not
 * rebuild every block of a long transcript.
 */

import { useMemo } from 'react';
import type { LanguageCode, SessionLanguagePair } from '@chatofy/types';
import type { ColorScheme } from '@/ui/theme';
import type { ConversationIdentity } from './conversation-identity';
import { effectiveStageAppearance, type DisplaySettings } from './display-settings';
import { spokenLanguagesOf } from './language-voice';
import { readingStyle } from './reading-style';
import { liveLines, transcriptBlocks, type TranscriptState } from './transcript-blocks';
import type { ConversationMode } from './translate-mode';
import type { PauseInterval, LiveTurn } from '@chatofy/realtime-client';

interface Input {
  state: TranscriptState;
  liveTurns: readonly (LiveTurn & { sessionId: string })[];
  identity: ConversationIdentity | null;
  running: boolean;
  /** The picker's pair as the chosen mode runs it. */
  pair: SessionLanguagePair;
  mode: ConversationMode;
  pauses: readonly PauseInterval[];
  audioOffsetMs: number | null;
  display: DisplaySettings;
  scheme: ColorScheme;
}

export function useTranslateView({
  state,
  liveTurns,
  identity,
  running,
  pair,
  mode,
  pauses,
  audioOffsetMs,
  display,
  scheme,
}: Input) {
  const readPair = identity?.pair ?? pair;
  const startedAtMs = identity ? Date.parse(identity.startedAt) : null;
  const { showTime } = display.appearance;

  const blocks = useMemo(
    () => transcriptBlocks(state, readPair, { startedAtMs, pauses, audioOffsetMs, showTime }),
    [state, readPair, startedAtMs, pauses, audioOffsetMs, showTime],
  );
  const live = useMemo(
    () => liveLines(liveTurns, new Set(blocks.flatMap((b) => b.sessionIds))),
    [liveTurns, blocks],
  );

  const reading = useMemo(
    () => readingStyle(display.appearance, display.textSize, scheme),
    [display.appearance, display.textSize, scheme],
  );
  const stage = useMemo(() => effectiveStageAppearance(display), [display]);
  const stageReading = useMemo(
    () => readingStyle(stage.appearance, stage.textSize, scheme),
    [stage, scheme],
  );

  const latestLive = live.at(-1);
  const latestBlock = blocks.at(-1);
  const captionLine = latestLive
    ? { translation: latestLive.translation, source: latestLive.sourceText, live: true }
    : latestBlock
      ? {
          translation: latestBlock.targetText,
          source: latestBlock.inTarget ? '' : latestBlock.sourceText,
          live: false,
        }
      : null;

  // The voice sheet edits the languages of the conversation running now, or of the
  // one the next Start would begin.
  const voicePair = running && identity ? identity.pair : pair;
  const voiceMode: ConversationMode =
    running && identity ? (identity.askedTwoWay ? 'two-way' : 'one-way') : mode;
  const voiceLanguages: LanguageCode[] = useMemo(
    () => spokenLanguagesOf(voicePair, voiceMode),
    [voicePair, voiceMode],
  );

  return {
    blocks,
    live,
    reading,
    stage,
    stageReading,
    captionLine,
    voiceLanguages,
    /** The language a one-way (untagged) reply is spoken in: the voiced pair's target. */
    voiceTarget: voicePair.target,
  };
}
