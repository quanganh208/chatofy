import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { creditsFault, microphoneFault } from './readiness.ts';

describe('microphoneFault', () => {
  it('reports a refusal before an absence', () => {
    assert.equal(microphoneFault('Denied', 0), 'mobile.translate.micDenied');
  });

  it('reports no microphone only when allowed and none is listed', () => {
    assert.equal(microphoneFault('Granted', 0), 'web.translate.micNotFound');
    assert.equal(microphoneFault('Granted', null), null);
    assert.equal(microphoneFault('Undetermined', 0), null);
    assert.equal(microphoneFault('Granted', 1), null);
  });
});

describe('creditsFault', () => {
  it('says nothing about a balance it has not read', () => {
    assert.equal(creditsFault(undefined, 'en'), null);
    assert.equal(creditsFault(null, 'en'), null);
  });

  it('refuses a start under one credit', () => {
    assert.deepEqual(creditsFault({ totalCredits: 0.5 }, 'en'), {
      key: 'common.billing.startRefused',
    });
  });

  it('warns at two credits or fewer, and not above', () => {
    assert.equal(creditsFault({ totalCredits: 2 }, 'en')?.key, 'common.billing.low');
    assert.equal(creditsFault({ totalCredits: 2.5 }, 'en'), null);
  });
});
