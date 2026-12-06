/**
 * Where an opened invite ends, and what that does to the invite this phone holds —
 * web's `/invite` rules (`invite-accept-client.tsx`), without the screen. Pure so the
 * mapping runs under `node --test`: a status moved between the sets below changes
 * which sign-ins an invite steers, and nothing on screen would show it.
 */

import type { InvitePreviewStatus } from '@chatofy/types';

/** Where the invite ends once there is nothing left to decide — web's `Outcome`. */
export type InviteOutcome = Exclude<InvitePreviewStatus, 'pending'> | 'invalid' | 'joined';

/** Over for good: the held token is dropped. Web's `FINAL_OUTCOMES`. */
const FINAL: ReadonlySet<InviteOutcome> = new Set([
  'accepted',
  'revoked',
  'expired',
  'already-member',
  'invalid',
  'joined',
]);

/**
 * Still good later, but not for this account now: the invite stays readable on its
 * screen and stops steering sign-ins. A freed seat or a left team makes a full team or
 * the cap good again; another address is the right account's to open. (Web parks the
 * first two; the phone parks the third too, since its sign-in also resumes a held
 * invite once and must not hand another account's invite to whoever signs in next.)
 */
const PARKED: ReadonlySet<InviteOutcome> = new Set(['team-cap', 'team-full', 'wrong-account']);

export type HeldInviteAction = 'clear' | 'park' | 'keep';

export function heldInviteAction(outcome: InviteOutcome | null): HeldInviteAction {
  if (outcome === null) return 'keep';
  if (FINAL.has(outcome)) return 'clear';
  return PARKED.has(outcome) ? 'park' : 'keep';
}

/**
 * The outcome a refused Join reads as: the refusal the API names (409 with a status),
 * else 403 as another address, 404 as a link no longer valid; anything else is a
 * failure to retry, not an outcome (null).
 */
export function acceptRefusalOutcome(
  status: number | null,
  refused: InviteOutcome | null,
): InviteOutcome | null {
  if (refused) return refused;
  if (status === 403) return 'wrong-account';
  if (status === 404) return 'invalid';
  return null;
}

export interface InviteState {
  /** The token from the link; null when it was missing or malformed. */
  token: string | null;
  accepted: boolean;
  /** What a refused Join read as (see `acceptRefusalOutcome`). */
  refusal: InviteOutcome | null;
  /** The preview's HTTP status when it failed, else null. */
  previewErrorStatus: number | null;
  /** The preview's answer when it loaded. */
  previewStatus: InvitePreviewStatus | null;
}

/** The outcome to show, or null while the invite can still be joined (or is loading). */
export function inviteOutcome(state: InviteState): InviteOutcome | null {
  if (state.token === null) return 'invalid';
  if (state.accepted) return 'joined';
  if (state.refusal) return state.refusal;
  if (state.previewErrorStatus === 404 || state.previewErrorStatus === 400) return 'invalid';
  if (state.previewStatus && state.previewStatus !== 'pending') return state.previewStatus;
  return null;
}
