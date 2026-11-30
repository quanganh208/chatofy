// GET /internal/identity/users/:id/auth-state — what a non-identity service
// reads on every authenticated request to decide whether a token is revoked.
// 404 when the user does not exist; the caller turns that into a 401.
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
