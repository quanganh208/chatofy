import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { creditAmountMessage, creditDate, creditSign } from './credit-amount.ts';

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
});
