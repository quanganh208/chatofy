import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { snapToStep } from './slider-step.ts';

describe('snapToStep', () => {
  it('snaps onto the grid and inside the bounds', () => {
    assert.equal(snapToStep(0.33, 0, 1, 0.05), 0.35);
    assert.equal(snapToStep(-1, 0, 1, 0.05), 0);
    assert.equal(snapToStep(7, 1, 10, 1), 7);
    assert.equal(snapToStep(12, 1, 10, 1), 10);
  });

  it('reads a decimal step at its own precision', () => {
    assert.equal(snapToStep(0.3, 0, 1, 0.1), 0.3);
    assert.equal(snapToStep(47, 0, 100, 5), 45);
  });
});
