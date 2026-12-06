import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { initialTurnKeyedTranscript } from '@chatofy/realtime-client';
import type { TranscriptSegment } from '@chatofy/types';
import {
  liveLines,
  orderedRows,
  transcriptBlocks,
  visibleLiveLines,
  type BlockTiming,
  type TranscriptState,
} from './transcript-blocks.ts';

const turn = (sessionId: string, text: string, translation: string) => ({
  sessionId,
  text,
  translation,
  language: undefined,
});

describe('live lines', () => {
  it('drops empty turns and those whose block has already settled', () => {
    const lines = liveLines(
      [turn('a', 'xin chào', 'hello'), turn('b', '', ''), turn('c', 'ơi', '')] as never,
      new Set(['a']),
    );
    assert.deepEqual(
      lines.map((line) => line.key),
      ['c'],
    );
  });

  it('shows a pane only the lines it has words for', () => {
    const lines = [
      { key: 'a', sourceText: 'ơi', translation: '', language: undefined },
      { key: 'b', sourceText: 'à', translation: 'ah', language: undefined },
    ];
    assert.deepEqual(
      visibleLiveLines(lines, 'target').map((line) => line.key),
      ['b'],
    );
    assert.equal(visibleLiveLines(lines, 'source').length, 2);
    assert.equal(visibleLiveLines(lines, 'both').length, 2);
  });
});

describe('orderedRows', () => {
  it('reads like a chat oldest first, and turns over with the live line on top', () => {
    assert.deepEqual(orderedRows([1, 2], [3], false), [1, 2, 3]);
    assert.deepEqual(orderedRows([1, 2], [3], true), [3, 2, 1]);
  });
});

const segment = (
  sessionId: string,
  language: 'vi' | 'en',
  sourceText: string,
  translations: Partial<Record<'vi' | 'en', string>>,
): TranscriptSegment => ({
  id: `seg-${sessionId}`,
  sessionId,
  speakerRole: language === 'vi' ? 'speaker_a' : 'speaker_b',
  sourceLanguages: [language],
  translations,
  sourceText,
  audioUrl: null,
  createdAt: '2026-12-05T00:00:00.000Z',
});

const START = 1_000;
const capture = (openedAt: number, closedAt: number, cutForced: boolean) => ({
  openedAt,
  closedAt,
  cutForced,
});

/** Three turns one speaker cut short twice: one block, attributed on mixed authority. */
const mixed: TranscriptState = {
  ...initialTurnKeyedTranscript,
  turns: [
    segment('a', 'vi', 'xin', { en: 'hello' }),
    segment('b', 'vi', 'chào', { en: 'there' }),
    segment('c', 'vi', 'bạn', { en: 'friend' }),
  ],
  captures: {
    a: capture(6_000, 7_000, true),
    b: capture(7_100, 8_000, true),
    c: capture(8_100, 9_000, false),
  },
  speakers: [{ id: 's1', label: 'Lan' }],
  attributions: {
    a: { speakerId: null, origin: 'pending' },
    b: { speakerId: 's1', origin: 'suggested' },
    c: { speakerId: 's1', origin: 'confirmed' },
  },
};

const timing = (patch: Partial<BlockTiming> = {}): BlockTiming => ({
  startedAtMs: START,
  pauses: [],
  audioOffsetMs: null,
  showTime: true,
  ...patch,
});

const ONE_WAY = { source: 'vi', target: 'en' } as const;

describe('transcriptBlocks', () => {
  it('names a block on its most authoritative attribution', () => {
    const [block, ...rest] = transcriptBlocks(mixed, ONE_WAY, timing());
    assert.equal(rest.length, 0);
    assert.deepEqual(block?.sessionIds, ['a', 'b', 'c']);
    assert.equal(block?.origin, 'confirmed');
    assert.equal(block?.speaker?.label, 'Lan');
    assert.equal(block?.inTarget, false);
    assert.equal(block?.tagged, false);
  });

  it('falls to a suggestion when nothing is confirmed, then to pending', () => {
    const suggested = transcriptBlocks(
      {
        ...mixed,
        attributions: { ...mixed.attributions, c: { speakerId: null, origin: 'pending' } },
      },
      ONE_WAY,
      timing(),
    );
    assert.equal(suggested[0]?.origin, 'suggested');
    const pending = transcriptBlocks(
      {
        ...mixed,
        attributions: {
          a: { speakerId: null, origin: 'pending' },
          b: { speakerId: null, origin: 'pending' },
          c: { speakerId: null, origin: 'pending' },
        },
      },
      ONE_WAY,
      timing(),
    );
    assert.equal(pending[0]?.origin, 'pending');
    assert.equal(pending[0]?.speaker, null);
  });

  it('says a turn already in the target once, and names its identified language', () => {
    const state: TranscriptState = {
      ...initialTurnKeyedTranscript,
      turns: [segment('e', 'en', 'good morning', {})],
      captures: { e: capture(2_000, 3_000, false) },
      languageModes: { e: 'detect' },
    };
    const [block] = transcriptBlocks(state, { source: 'detect', target: 'en' }, timing());
    assert.equal(block?.inTarget, true);
    assert.equal(block?.targetText, 'good morning');
    assert.equal(block?.tagged, true);
  });

  it('places a block in the recording: from the start, after the offset, less the pauses', () => {
    const atMs = (patch: Partial<BlockTiming>) =>
      transcriptBlocks(mixed, ONE_WAY, timing(patch))[0]?.atMs;
    assert.equal(atMs({}), 5_000);
    assert.equal(atMs({ audioOffsetMs: 500 }), 4_500);
    assert.equal(atMs({ pauses: [{ startedAt: 2_000, endedAt: 4_000 }] }), 3_000);
    // A pause after the turn moves nothing.
    assert.equal(atMs({ pauses: [{ startedAt: 9_500, endedAt: 9_900 }] }), 5_000);
  });

  it('shows no time when times are hidden or the conversation has no start', () => {
    assert.equal(transcriptBlocks(mixed, ONE_WAY, timing({ showTime: false }))[0]?.atMs, null);
    assert.equal(transcriptBlocks(mixed, ONE_WAY, timing({ startedAtMs: null }))[0]?.atMs, null);
  });

  it('marks a block unheard when any of its turns was never read aloud', () => {
    const [block] = transcriptBlocks({ ...mixed, unheard: { b: 'backlog' } }, ONE_WAY, timing());
    assert.equal(block?.unheard, true);
  });
});
