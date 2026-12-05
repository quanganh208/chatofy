import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { recordingRetry } from './recording-retry.ts';

describe('recordingRetry', () => {
  it('fetches again after a failed fetch, however often', () => {
    assert.equal(
      recordingRetry({ fetchFailed: true, playerFailed: false, freshRetryUsed: false }),
      'refetch',
    );
    assert.equal(
      recordingRetry({ fetchFailed: true, playerFailed: false, freshRetryUsed: true }),
      'refetch',
    );
  });

  it('drops the copy and fetches afresh after the first player failure', () => {
    assert.equal(
      recordingRetry({ fetchFailed: false, playerFailed: true, freshRetryUsed: false }),
      'refetch-fresh',
    );
  });

  it('does not download the same file again after a second player failure', () => {
    assert.equal(
      recordingRetry({ fetchFailed: false, playerFailed: true, freshRetryUsed: true }),
      'none',
    );
  });

  it('has nothing to retry when nothing failed', () => {
    assert.equal(
      recordingRetry({ fetchFailed: false, playerFailed: false, freshRetryUsed: false }),
      'none',
    );
  });
});
