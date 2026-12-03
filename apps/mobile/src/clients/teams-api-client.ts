/**
 * Teams, members and invites — the same routes and schemas web's
 * `teams-api-client.ts` uses. A non-member gets 404 on every team route, a member
 * below the role an action needs gets 403; the screens map those to words.
 */

import { z } from 'zod';
import { ApiClientError } from '@chatofy/api-client';
import {
  acceptInviteResponseSchema,
  inviteRefusalStatusSchema,
  invitePreviewResponseSchema,
  teamInviteListResponseSchema,
  teamInviteResponseSchema,
  teamListResponseSchema,
  teamMemberListResponseSchema,
  teamMemberResponseSchema,
  teamResponseSchema,
  type ChangeMemberRoleRequest,
  type CreateTeamInviteRequest,
  type CreateTeamRequest,
  type InviteRefusalStatus,
  type RenameTeamRequest,
} from '@chatofy/types';
import { api } from './api-client';

const teamPath = (teamId: string) => `/teams/${encodeURIComponent(teamId)}`;

export function listTeams() {
  return api.apiFetch('/teams', teamListResponseSchema);
}

export function createTeam(body: CreateTeamRequest) {
  return api.apiFetch('/teams', teamResponseSchema, { method: 'POST', body: JSON.stringify(body) });
}

export function renameTeam(teamId: string, body: RenameTeamRequest) {
  return api.apiFetch(teamPath(teamId), teamResponseSchema, {
    method: 'PATCH',
    body: JSON.stringify(body),
  });
}

/** Owner only. Deletes the team's library with it. */
export function deleteTeam(teamId: string) {
  return api.apiFetch(teamPath(teamId), z.undefined(), { method: 'DELETE' });
}

/** A plain member's list carries emails for their own row only. */
export function listTeamMembers(teamId: string) {
  return api.apiFetch(`${teamPath(teamId)}/members`, teamMemberListResponseSchema);
}

export function changeTeamMemberRole(
  teamId: string,
  memberId: string,
  body: ChangeMemberRoleRequest,
) {
  return api.apiFetch(
    `${teamPath(teamId)}/members/${encodeURIComponent(memberId)}`,
    teamMemberResponseSchema,
    { method: 'PATCH', body: JSON.stringify(body) },
  );
}

/** Removes a member — or, with the reader's own member id, leaves the team. */
export function removeTeamMember(teamId: string, memberId: string) {
  return api.apiFetch(
    `${teamPath(teamId)}/members/${encodeURIComponent(memberId)}`,
    z.undefined(),
    { method: 'DELETE' },
  );
}

export function listTeamInvites(teamId: string) {
  return api.apiFetch(`${teamPath(teamId)}/invites`, teamInviteListResponseSchema);
}

export function createTeamInvite(teamId: string, body: CreateTeamInviteRequest) {
  return api.apiFetch(`${teamPath(teamId)}/invites`, teamInviteResponseSchema, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function revokeTeamInvite(teamId: string, inviteId: string) {
  return api.apiFetch(
    `${teamPath(teamId)}/invites/${encodeURIComponent(inviteId)}`,
    z.undefined(),
    { method: 'DELETE' },
  );
}

/** What an invite link offers, read before accepting: the team, the role, who sent it. */
export function previewTeamInvite(token: string) {
  return api.apiFetch('/team-invites/preview', invitePreviewResponseSchema, {
    method: 'POST',
    body: JSON.stringify({ token }),
  });
}

export function acceptTeamInvite(token: string) {
  return api.apiFetch('/team-invites/accept', acceptInviteResponseSchema, {
    method: 'POST',
    body: JSON.stringify({ token }),
  });
}

/** Why an accept was refused, when the API says the invite is no longer pending. */
export function inviteRefusalStatus(err: unknown): InviteRefusalStatus | null {
  if (!(err instanceof ApiClientError)) return null;
  if (err.status !== 409 || err.error.code !== 'INVITE_NOT_PENDING') return null;
  const parsed = inviteRefusalStatusSchema.safeParse(err.error.details?.[0]?.message);
  return parsed.success ? parsed.data : null;
}
