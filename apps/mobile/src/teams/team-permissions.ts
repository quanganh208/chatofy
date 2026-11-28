/**
 * Who may do what in a team — the table in
 * `docs/architecture/teams-and-shared-libraries.md`, enforced by the API and mirrored
 * here only to decide which controls to draw. The API's answer stays the authority.
 */

import type { TeamRole } from '@chatofy/types';

export const canRenameOrDelete = (role: TeamRole): boolean => role === 'owner';

export const canInvite = (role: TeamRole): boolean => role === 'owner' || role === 'admin';

/** Inviting an admin and changing roles are the owner's. */
export const canInviteAdmin = (role: TeamRole): boolean => role === 'owner';
export const canChangeRoles = (role: TeamRole): boolean => role === 'owner';

/** The owner removes anyone but themself; an admin removes members only. */
export function canRemove(actor: TeamRole, target: TeamRole, targetIsSelf: boolean): boolean {
  if (targetIsSelf || target === 'owner') return false;
  if (actor === 'owner') return true;
  return actor === 'admin' && target === 'member';
}

/** The owner deletes the team instead of leaving it. */
export const canLeave = (role: TeamRole): boolean => role !== 'owner';

/** Teammates' emails are visible to the owner and admins; a member sees only their own. */
export const seesEmails = (role: TeamRole): boolean => role === 'owner' || role === 'admin';

/**
 * Whether a library row (a team glossary or AI Context) may be edited: the API sends
 * `canEdit` per row; a personal row has none and is always the reader's.
 */
export const canEditRow = (row: { canEdit?: boolean }): boolean => row.canEdit !== false;
