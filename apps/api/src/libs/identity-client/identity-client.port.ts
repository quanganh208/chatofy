import type { IdentityUserProfile } from '@chatofy/types/internal';

import type { TokenRevocationState } from '../auth-guard/verify-access-token';

/** The identity client's injection token. */
export const IDENTITY_CLIENT = Symbol('IDENTITY_CLIENT');

/**
 * What a service other than identity may ask identity. Bound in-process in
 * the monolith (identity's own users service) and over HTTP in a split
 * service. Every method throws `IdentityUnavailableError` when identity
 * cannot answer; a user who does not exist is `null` or absent, never a throw.
 */
export interface IdentityClientPort {
  /** The revocation state behind every token check; `null` when the user is gone. */
  authState(userId: string): Promise<TokenRevocationState | null>;
  /** The profiles that exist among `ids`, in no particular order. */
  profilesByIds(ids: readonly string[]): Promise<IdentityUserProfile[]>;
  /** The account with exactly this (already normalised) email, or `null`. */
  profileByEmail(email: string): Promise<IdentityUserProfile | null>;
}

/** The profile of one id, or `null` when there is no such user. */
export async function profileById(
  client: IdentityClientPort,
  id: string,
): Promise<IdentityUserProfile | null> {
  const [profile] = await client.profilesByIds([id]);
  return profile ?? null;
}
