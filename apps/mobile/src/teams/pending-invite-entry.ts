/**
 * The stored form of an invite this phone is holding until it is used: web's
 * `lib/pending-invite.ts` rules, without the storage. Pure so the rules run under
 * `node --test`; `pending-invite.ts` reads and writes the value.
 *
 * An entry is ignored after 7 days, the invite's own lifetime. A parked entry (the
 * team is full, or the reader is at the team cap) stays readable on the invite
 * screen but no longer pulls every later sign-in back to a screen that can only say no.
 */

import { teamInviteTokenSchema } from '@chatofy/types';

export const PENDING_INVITE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export interface PendingInviteEntry {
  token: string;
  savedAt: number;
  parked: boolean;
}

export function serializePendingInvite(entry: PendingInviteEntry): string {
  return JSON.stringify(entry);
}

/** The entry, or null when absent, malformed, or older than 7 days. */
export function parsePendingInvite(raw: string | null, now: number): PendingInviteEntry | null {
  if (!raw) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!value || typeof value !== 'object') return null;
  const { token, savedAt, parked } = value as Record<string, unknown>;
  if (!teamInviteTokenSchema.safeParse(token).success || typeof token !== 'string') return null;
  if (typeof savedAt !== 'number' || now - savedAt > PENDING_INVITE_MAX_AGE_MS) return null;
  return { token, savedAt, parked: parked === true };
}

/**
 * The entry to store when `token` is saved over `held`. The same invite opened again
 * keeps whether it was parked, unless `unpark` says the parking no longer applies —
 * a wrong-account outcome parks it for the account that saw it, and signing that
 * account out hands it, resumable again, to whoever signs in or up next.
 */
export function entryToSave(
  held: PendingInviteEntry | null,
  token: string,
  now: number,
  unpark = false,
): PendingInviteEntry {
  const parked = !unpark && held?.token === token ? held.parked : false;
  return { token, savedAt: now, parked };
}

/** The in-app path a fresh sign-in continues to for a held invite, or null. */
export function inviteResumePath(entry: PendingInviteEntry | null): string | null {
  if (!entry || entry.parked) return null;
  return `/invite?token=${encodeURIComponent(entry.token)}`;
}

/** The invite token carried in a `next` path (`/invite?token=…`), or null. */
export function inviteTokenInNext(next: unknown): string | null {
  if (typeof next !== 'string' || !next.startsWith('/invite')) return null;
  const match = /[?&]token=([^&#]+)/.exec(next);
  if (!match?.[1]) return null;
  let token: string;
  try {
    token = decodeURIComponent(match[1]);
  } catch {
    return null;
  }
  return teamInviteTokenSchema.safeParse(token).success ? token : null;
}
