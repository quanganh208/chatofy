// POST /internal/identity/users/lookup — the profile fields other services may
// read about a user. Nothing else about an account leaves identity.
import { z } from 'zod';

export const identityUserLookupRequestSchema = z
  .object({
    ids: z.array(z.string().min(1)).max(500).optional(),
    email: z.string().min(1).optional(),
  })
  .refine((body) => (body.ids === undefined) !== (body.email === undefined), {
    message: 'exactly one of ids or email',
  });
export type IdentityUserLookupRequest = z.infer<typeof identityUserLookupRequestSchema>;

export const identityUserProfileSchema = z.object({
  id: z.string(),
  email: z.string(),
  name: z.string().nullable(),
  locale: z.string().nullable(),
  /** Storage key of the profile photo; the caller signs its own URL. */
  avatarKey: z.string().nullable(),
});
export type IdentityUserProfile = z.infer<typeof identityUserProfileSchema>;

export const identityUserLookupResponseSchema = z.object({
  users: z.array(identityUserProfileSchema),
});
export type IdentityUserLookupResponse = z.infer<typeof identityUserLookupResponseSchema>;
