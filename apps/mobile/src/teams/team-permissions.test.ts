import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  canChangeRoles,
  canEditRow,
  canInvite,
  canInviteAdmin,
  canLeave,
  canRemove,
  canRenameOrDelete,
  seesEmails,
} from './team-permissions.ts';

describe('team permissions', () => {
  it('leaves renaming, deleting, admin invites and roles to the owner', () => {
    for (const check of [canRenameOrDelete, canInviteAdmin, canChangeRoles]) {
      assert.equal(check('owner'), true);
      assert.equal(check('admin'), false);
      assert.equal(check('member'), false);
    }
  });

  it('lets owners and admins invite members and see emails', () => {
    for (const check of [canInvite, seesEmails]) {
      assert.deepEqual((['owner', 'admin', 'member'] as const).map(check), [true, true, false]);
    }
  });

  it('lets the owner remove anyone else, and an admin members only', () => {
    assert.equal(canRemove('owner', 'admin', false), true);
    assert.equal(canRemove('owner', 'member', false), true);
    assert.equal(canRemove('admin', 'member', false), true);
    assert.equal(canRemove('admin', 'admin', false), false);
    assert.equal(canRemove('member', 'member', false), false);
    assert.equal(canRemove('owner', 'owner', true), false);
  });

  it('has the owner delete rather than leave', () => {
    assert.equal(canLeave('owner'), false);
    assert.equal(canLeave('admin'), true);
    assert.equal(canLeave('member'), true);
  });

  it('treats a row without canEdit as the reader’s own', () => {
    assert.equal(canEditRow({}), true);
    assert.equal(canEditRow({ canEdit: true }), true);
    assert.equal(canEditRow({ canEdit: false }), false);
  });
});
