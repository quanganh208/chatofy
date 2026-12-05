import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { formatOffset, mediaOffset } from './transcript-time.ts';

describe('formatOffset', () => {
  it('writes m:ss, flooring the seconds, and h:mm:ss past an hour', () => {
    assert.equal(formatOffset(5_900), '0:05');
    assert.equal(formatOffset(72_000), '1:12');
    assert.equal(formatOffset(3_725_000), '1:02:05');
    assert.equal(formatOffset(-1_000), '0:00');
  });
});

describe('mediaOffset', () => {
  it('moves conversation time onto the recording clock, never below zero', () => {
    assert.equal(mediaOffset(10_000, 4_000), 6_000);
    assert.equal(mediaOffset(1_000, 4_000), 0);
    assert.equal(mediaOffset(1_000, null), 1_000);
  });

  it('keeps a turn with no measured offset without a time', () => {
    assert.equal(mediaOffset(null, 4_000), null);
  });
});
