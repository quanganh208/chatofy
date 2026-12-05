import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  elapsedSeconds,
  formatElapsed,
  isPausedNow,
  mediaOffset,
  recordingOffsetMs,
} from './elapsed-time.ts';

const start = '2026-12-05T10:00:00.000Z';
const t0 = Date.parse(start);

describe('elapsedSeconds', () => {
  it('counts active time and leaves closed pauses out', () => {
    const pauses = [{ startedAt: t0 + 10_000, endedAt: t0 + 40_000 }];
    assert.equal(elapsedSeconds(start, pauses, t0 + 60_000), 30);
  });

  it('holds still while a pause is open', () => {
    const pauses = [{ startedAt: t0 + 10_000, endedAt: null }];
    assert.equal(elapsedSeconds(start, pauses, t0 + 99_000), 10);
    assert.equal(isPausedNow(pauses), true);
  });

  it('reads 0 for no start, a malformed one or a future one', () => {
    assert.equal(elapsedSeconds(null, [], t0), 0);
    assert.equal(elapsedSeconds('not a date', [], t0), 0);
    assert.equal(elapsedSeconds(start, [], t0 - 5000), 0);
  });
});

describe('formatElapsed', () => {
  it('reads m:ss, widening to h:mm:ss at an hour', () => {
    assert.equal(formatElapsed(0), '0:00');
    assert.equal(formatElapsed(69), '1:09');
    assert.equal(formatElapsed(3600 + 61), '1:01:01');
  });
});

describe('recording offsets', () => {
  it('places the recording relative to the conversation, capped', () => {
    assert.equal(recordingOffsetMs(t0 + 1500, start, 10_000), 1500);
    assert.equal(recordingOffsetMs(t0 - 1500, start, 10_000), 0);
    assert.equal(recordingOffsetMs(t0 + 99_000, start, 10_000), 10_000);
    assert.equal(recordingOffsetMs(null, start, 10_000), null);
  });

  it('moves a turn onto the recording clock', () => {
    assert.equal(mediaOffset(5000, 1500), 3500);
    assert.equal(mediaOffset(1000, 1500), 0);
    assert.equal(mediaOffset(null, 1500), null);
    assert.equal(mediaOffset(5000, null), 5000);
  });
});
