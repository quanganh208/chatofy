/**
 * Words for team roles and refusals, shared by every team screen — the same table as
 * web's `team-copy.ts`.
 */

import { ApiClientError } from '@chatofy/api-client';
import type { MessageKey } from '@chatofy/i18n';
import type { TeamRole } from '@chatofy/types';

export const ROLE_KEY: Record<TeamRole, MessageKey> = {
  owner: 'web.team.roleOwner',
  admin: 'web.team.roleAdmin',
  member: 'web.team.roleMember',
};

/** A refusal's words by HTTP status, else the generic "didn't go through". */
export function refusalKey(
  err: unknown,
  byStatus: Partial<Record<number, MessageKey>> = {},
): MessageKey {
  if (err instanceof ApiClientError) return byStatus[err.status] ?? 'web.team.actionFailed';
  return 'web.team.actionFailed';
}
