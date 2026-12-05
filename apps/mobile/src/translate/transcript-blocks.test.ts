import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { liveLines, orderedRows, visibleLiveLines } from './transcript-blocks.ts';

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
