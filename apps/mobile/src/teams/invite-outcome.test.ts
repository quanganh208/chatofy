import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  acceptRefusalOutcome,
  heldInviteAction,
  inviteOutcome,
  type InviteState,
} from './invite-outcome.ts';

const loading: InviteState = {
  token: 't',
  accepted: false,
  refusal: null,
  previewErrorStatus: null,
  previewStatus: null,
};

describe('invite outcome', () => {
  it('reads a missing or malformed link as not valid', () => {
    assert.equal(inviteOutcome({ ...loading, token: null }), 'invalid');
  });

  it('has no outcome while loading or while the invite can be joined', () => {
    assert.equal(inviteOutcome(loading), null);
    assert.equal(inviteOutcome({ ...loading, previewStatus: 'pending' }), null);
  });

  it('reads a preview that is gone (400 or 404) as not valid, other failures as retryable', () => {
    assert.equal(inviteOutcome({ ...loading, previewErrorStatus: 404 }), 'invalid');
    assert.equal(inviteOutcome({ ...loading, previewErrorStatus: 400 }), 'invalid');
    assert.equal(inviteOutcome({ ...loading, previewErrorStatus: 500 }), null);
  });

  it('takes a non-pending preview status as the outcome', () => {
    assert.equal(inviteOutcome({ ...loading, previewStatus: 'expired' }), 'expired');
    assert.equal(inviteOutcome({ ...loading, previewStatus: 'team-full' }), 'team-full');
  });

  it('puts a join and a refused join ahead of the preview', () => {
    const pending: InviteState = { ...loading, previewStatus: 'pending' };
    assert.equal(inviteOutcome({ ...pending, accepted: true }), 'joined');
    assert.equal(inviteOutcome({ ...pending, refusal: 'team-cap' }), 'team-cap');
  });

  it('maps a refused join: named refusal, then 403 and 404; anything else is no outcome', () => {
    assert.equal(acceptRefusalOutcome(409, 'revoked'), 'revoked');
    assert.equal(acceptRefusalOutcome(403, null), 'wrong-account');
    assert.equal(acceptRefusalOutcome(404, null), 'invalid');
    assert.equal(acceptRefusalOutcome(500, null), null);
    assert.equal(acceptRefusalOutcome(null, null), null);
  });
});

describe('held invite action', () => {
  it('drops the invite on every final outcome', () => {
    for (const outcome of [
      'accepted',
      'revoked',
      'expired',
      'already-member',
      'invalid',
      'joined',
    ] as const) {
      assert.equal(heldInviteAction(outcome), 'clear', outcome);
    }
  });

  it('parks it when the team is full, at the cap, or sent to another address', () => {
    assert.equal(heldInviteAction('team-full'), 'park');
    assert.equal(heldInviteAction('team-cap'), 'park');
    assert.equal(heldInviteAction('wrong-account'), 'park');
  });

  it('keeps it while there is no outcome yet', () => {
    assert.equal(heldInviteAction(null), 'keep');
  });
});
