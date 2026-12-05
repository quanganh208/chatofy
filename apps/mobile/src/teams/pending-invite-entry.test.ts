import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  PENDING_INVITE_MAX_AGE_MS,
  inviteResumePath,
  inviteTokenInNext,
  parsePendingInvite,
  serializePendingInvite,
} from './pending-invite-entry.ts';

const TOKEN = 'a'.repeat(40) + '_-Z';
const NOW = 1_000_000_000_000;

describe('parsePendingInvite', () => {
  it('reads back what was written', () => {
    const raw = serializePendingInvite({ token: TOKEN, savedAt: NOW, parked: false });
    assert.deepEqual(parsePendingInvite(raw, NOW), { token: TOKEN, savedAt: NOW, parked: false });
  });

  it('drops an entry older than the invite lifetime', () => {
    const raw = serializePendingInvite({ token: TOKEN, savedAt: NOW, parked: false });
    assert.equal(parsePendingInvite(raw, NOW + PENDING_INVITE_MAX_AGE_MS + 1), null);
  });

  it('drops a malformed entry or token', () => {
    assert.equal(parsePendingInvite(null, NOW), null);
    assert.equal(parsePendingInvite('{', NOW), null);
    assert.equal(parsePendingInvite('{"token":"short","savedAt":1}', NOW), null);
    assert.equal(parsePendingInvite(JSON.stringify({ token: TOKEN }), NOW), null);
  });
});

describe('inviteResumePath', () => {
  it('sends a sign-in to a held invite, but not a parked one', () => {
    assert.equal(
      inviteResumePath({ token: TOKEN, savedAt: NOW, parked: false }),
      `/invite?token=${TOKEN}`,
    );
    assert.equal(inviteResumePath({ token: TOKEN, savedAt: NOW, parked: true }), null);
    assert.equal(inviteResumePath(null), null);
  });
});

describe('inviteTokenInNext', () => {
  it('reads the token an invite path carries', () => {
    assert.equal(inviteTokenInNext(`/invite?token=${TOKEN}`), TOKEN);
  });

  it('ignores other paths and malformed tokens', () => {
    assert.equal(inviteTokenInNext(`/home?token=${TOKEN}`), null);
    assert.equal(inviteTokenInNext('/invite?token=short'), null);
    assert.equal(inviteTokenInNext(undefined), null);
  });
});
