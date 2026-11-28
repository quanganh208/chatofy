/**
 * The token inside a team invite, from whatever the reader has: the link the email
 * carried (web's `/invite?token=…`), the app's own `chatofy://invite?token=…`, or the
 * bare token. Null when nothing in it has the token's shape.
 */

import { teamInviteTokenSchema } from '@chatofy/types';

export function inviteTokenFrom(text: unknown): string | null {
  if (typeof text !== 'string') return null;
  const trimmed = text.trim();
  if (teamInviteTokenSchema.safeParse(trimmed).success) return trimmed;
  const match = /[?&]token=([^&#\s]+)/.exec(trimmed);
  if (!match?.[1]) return null;
  let token: string;
  try {
    token = decodeURIComponent(match[1]);
  } catch {
    return null;
  }
  return teamInviteTokenSchema.safeParse(token).success ? token : null;
}
