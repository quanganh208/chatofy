import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { en, vi } from '@chatofy/i18n';
import { groupByDay, groupByDayOf, historyDayLabel } from './day-groups.ts';

const NOW = new Date(2026, 10, 29, 10, 0);
const EN = { today: en['web.billing.usageToday'], yesterday: en['web.billing.usageYesterday'] };
const VI = { today: vi['web.billing.usageToday'], yesterday: vi['web.billing.usageYesterday'] };

describe('groupByDay', () => {
  it('groups conversations of the same local day, keeping their order', () => {
    const items = [
      { id: 'a', startedAt: new Date(2026, 10, 29, 9, 0).toISOString() },
      { id: 'b', startedAt: new Date(2026, 10, 29, 8, 0).toISOString() },
      { id: 'c', startedAt: new Date(2026, 10, 28, 20, 0).toISOString() },
      { id: 'd', startedAt: new Date(2026, 9, 3, 12, 0).toISOString() },
    ];
    const groups = groupByDay(items, 'en', EN, NOW);
    assert.deepEqual(
      groups.map((g) => g.items.map((i) => i.id)),
      [['a', 'b'], ['c'], ['d']],
    );
    assert.deepEqual(
      groups.map((g) => g.key),
      ['2026-11-29', '2026-11-28', '2026-10-03'],
    );
    assert.deepEqual(
      groups.slice(0, 2).map((g) => g.label),
      ['Today', 'Yesterday'],
    );
  });

  it('heads a day that comes back after another a second time, under its own key', () => {
    const items = [
      { id: 'a', startedAt: new Date(2026, 10, 29, 9, 0).toISOString() },
      { id: 'b', startedAt: new Date(2026, 10, 28, 9, 0).toISOString() },
      { id: 'c', startedAt: new Date(2026, 10, 29, 8, 0).toISOString() },
    ];
    assert.deepEqual(
      groupByDay(items, 'en', EN, NOW).map((g) => g.key),
      ['2026-11-29', '2026-11-28', '2026-11-29#2'],
    );
  });

  it('labels each group with the label it is given', () => {
    const items = [{ at: new Date(2026, 10, 29, 9).toISOString() }];
    assert.equal(
      groupByDayOf(
        items,
        (i) => i.at,
        () => 'X',
      )[0]?.label,
      'X',
    );
  });
});

describe('historyDayLabel', () => {
  it('names today and yesterday in the interface language, as web does', () => {
    assert.equal(historyDayLabel(new Date(2026, 10, 29, 7), NOW, 'en', EN), 'Today');
    assert.equal(historyDayLabel(new Date(2026, 10, 28, 23), NOW, 'en', EN), 'Yesterday');
    assert.equal(historyDayLabel(new Date(2026, 10, 29, 7), NOW, 'vi', VI), 'Hôm nay');
    assert.equal(historyDayLabel(new Date(2026, 10, 28, 1), NOW, 'vi', VI), 'Hôm qua');
  });

  it('does not need Intl.RelativeTimeFormat, which Hermes on Android lacks', () => {
    const saved = Intl.RelativeTimeFormat;
    // Removed for this case only, the way the phone's engine has it.
    Reflect.deleteProperty(Intl, 'RelativeTimeFormat');
    try {
      assert.equal(historyDayLabel(new Date(2026, 10, 29, 7), NOW, 'en', EN), 'Today');
      assert.equal(historyDayLabel(new Date(2026, 10, 28, 7), NOW, 'en', EN), 'Yesterday');
    } finally {
      Object.defineProperty(Intl, 'RelativeTimeFormat', {
        value: saved,
        configurable: true,
        writable: true,
      });
    }
  });

  it('names an older day by weekday and date without the year', () => {
    assert.match(historyDayLabel(new Date(2026, 9, 3), NOW, 'en', EN), /Oct 3/);
    assert.doesNotMatch(historyDayLabel(new Date(2025, 9, 3), NOW, 'en', EN), /2025/);
    assert.match(historyDayLabel(new Date(2026, 9, 3), NOW, 'vi', VI), /tháng 10/);
  });
});
