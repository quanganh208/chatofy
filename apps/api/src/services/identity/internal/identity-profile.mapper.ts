import type { IdentityUserProfile } from '@chatofy/types/internal';

import type { UserRecord } from '../users/interfaces/user-repository.interface';

/** The only fields of an account that leave identity. */
export function toIdentityProfile(user: UserRecord): IdentityUserProfile {
  return {
    id: user.id,
    email: user.email,
    name: user.name ?? null,
    locale: user.locale,
    avatarKey: user.avatarKey ?? null,
  };
}
