import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createPickSequence } from './latest-pick.ts';

describe('createPickSequence', () => {
  it('treats only the newest pick as current', () => {
    const picks = createPickSequence();
    const first = picks.start();
    assert.equal(picks.isLatest(first), true);
    const second = picks.start();
    assert.equal(picks.isLatest(first), false);
    assert.equal(picks.isLatest(second), true);
  });

  it('keeps separate sequences apart', () => {
    const a = createPickSequence();
    const b = createPickSequence();
    const pick = a.start();
    b.start();
    b.start();
    assert.equal(a.isLatest(pick), true);
  });
});
