import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  checkoutLanded,
  creditAmountMessage,
  creditDate,
  creditShare,
  creditSign,
  usageDayWord,
} from './credit-amount.ts';

describe('credit amounts', () => {
  it('writes the singular by hand and drops the sign', () => {
    assert.deepEqual(creditAmountMessage(1), { key: 'common.billing.creditAmountOne' });
    assert.deepEqual(creditAmountMessage(-1), { key: 'common.billing.creditAmountOne' });
    assert.deepEqual(creditAmountMessage(2.5), {
      key: 'common.billing.creditAmount',
      vars: { credits: '2.5' },
    });
    assert.deepEqual(creditAmountMessage(36000), {
      key: 'common.billing.creditAmount',
      vars: { credits: '36,000' },
    });
    assert.deepEqual(creditAmountMessage(0), {
      key: 'common.billing.creditAmount',
      vars: { credits: '0' },
    });
  });

  it('writes the number the way the interface language does', () => {
    assert.deepEqual(creditAmountMessage(36000.5, 'vi'), {
      key: 'common.billing.creditAmount',
      vars: { credits: '36.000,5' },
    });
  });

  it('leads a spend with a minus and a grant with a plus', () => {
    assert.equal(creditSign(-0.5), '−');
    assert.equal(creditSign(600), '+');
    assert.equal(creditSign(0), '');
  });

  it('formats a date and passes an unreadable one through', () => {
    assert.match(creditDate('2026-12-01T12:00:00.000Z'), /Dec \d{1,2}, 2026/);
    assert.equal(creditDate('not a date'), 'not a date');
  });

  it('splits the balance into whole-number shares, empty when there is none', () => {
    assert.equal(creditShare(90, 120), 75);
    assert.equal(creditShare(1, 3), 33);
    assert.equal(creditShare(10, 0), 0);
    assert.equal(creditShare(-5, 10), 0);
    assert.equal(creditShare(200, 100), 100);
  });

  it('words today and yesterday by local day, and dates the rest', () => {
    const now = new Date(2026, 11, 5, 9, 0);
    assert.equal(usageDayWord(new Date(2026, 11, 5, 0, 1).toISOString(), now), 'today');
    assert.equal(usageDayWord(new Date(2026, 11, 4, 23, 59).toISOString(), now), 'yesterday');
    assert.equal(usageDayWord(new Date(2026, 11, 3, 12).toISOString(), now), null);
    assert.equal(usageDayWord('not a date', now), null);
  });

  it('says a checkout landed only when credits grew or Pro arrived', () => {
    const free = { totalCredits: 120, plan: 'free' };
    assert.equal(checkoutLanded(free, { totalCredits: 120, plan: 'free' }), false);
    assert.equal(checkoutLanded(free, { totalCredits: 100, plan: 'free' }), false);
    assert.equal(checkoutLanded(free, { totalCredits: 1120, plan: 'free' }), true);
    assert.equal(checkoutLanded(free, { totalCredits: 120, plan: 'pro' }), true);
    assert.equal(
      checkoutLanded({ totalCredits: 50, plan: 'pro' }, { totalCredits: 50, plan: 'pro' }),
      false,
    );
  });
});
