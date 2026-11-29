import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { dayLabel, groupByDay } from './day-groups.ts';

const NOW = new Date(2026, 10, 29, 10, 0);

describe('groupByDay', () => {
  it('groups conversations of the same local day, keeping their order', () => {
    const items = [
      { id: 'a', startedAt: new Date(2026, 10, 29, 9, 0).toISOString() },
      { id: 'b', startedAt: new Date(2026, 10, 29, 8, 0).toISOString() },
      { id: 'c', startedAt: new Date(2026, 10, 28, 20, 0).toISOString() },
      { id: 'd', startedAt: new Date(2026, 9, 3, 12, 0).toISOString() },
    ];
    const groups = groupByDay(items, 'en', NOW);
    assert.deepEqual(
      groups.map((g) => g.items.map((i) => i.id)),
      [['a', 'b'], ['c'], ['d']],
    );
    assert.deepEqual(
      groups.map((g) => g.key),
      ['2026-11-29', '2026-11-28', '2026-10-03'],
    );
  });
});

describe('dayLabel', () => {
  it('says today and yesterday in words, capitalised', () => {
    assert.equal(dayLabel(new Date(2026, 10, 29, 7), NOW, 'en'), 'Today');
    assert.equal(dayLabel(new Date(2026, 10, 28, 23), NOW, 'en'), 'Yesterday');
    assert.equal(dayLabel(new Date(2026, 10, 29, 7), NOW, 'vi'), 'Hôm nay');
  });

  it('names an older day by its date, with the year only when it differs', () => {
    assert.match(dayLabel(new Date(2026, 9, 3), NOW, 'en'), /October 3/);
    assert.doesNotMatch(dayLabel(new Date(2026, 9, 3), NOW, 'en'), /2026/);
    assert.match(dayLabel(new Date(2025, 9, 3), NOW, 'en'), /2025/);
  });
});
