// GET /internal/identity/users/:id/auth-state — what a non-identity service
// reads on every authenticated request to decide whether a token is revoked.
//
// A user who does not exist is a 200 whose data is null, never a 404: the
// internal path gate answers 404 to a bad caller token too, and a client that
// read every 404 as "user gone" would answer each request 401 and sign every
// user out over one misconfigured token. Any non-2xx is an outage.
import { z } from 'zod';

const instantSchema = z.string().datetime({ offset: true }).nullable();

export const identityAuthStateSchema = z.object({
  /** When the password last changed; a token issued before it is revoked. */
  passwordChangedAt: instantSchema,
  /**
   * When every session was ended at once; a token issued before it is
   * revoked. Always null until identity records a revoke-all instant.
   */
  sessionsRevokedAt: instantSchema,
});
export type IdentityAuthState = z.infer<typeof identityAuthStateSchema>;

/** The response's data: the state, or null when there is no such user. */
export const identityAuthStateResponseSchema = identityAuthStateSchema.nullable();
