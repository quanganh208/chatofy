import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { coverCrop } from './cover-crop.ts';

describe('coverCrop', () => {
  it('takes the centred square of a landscape image', () => {
    assert.deepEqual(coverCrop(400, 300), { sx: 50, sy: 0, sw: 300, sh: 300 });
  });
  it('takes the centred square of a portrait image', () => {
    assert.deepEqual(coverCrop(300, 401), { sx: 0, sy: 51, sw: 300, sh: 300 });
  });
  it('leaves a square image whole', () => {
    assert.deepEqual(coverCrop(128, 128), { sx: 0, sy: 0, sw: 128, sh: 128 });
  });
});
