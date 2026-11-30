import type { IdentityUserProfile } from '@chatofy/types/internal';

import { HttpIdentityClient } from '../../../libs/identity-client/http-identity-client';
import type { IdentityClientPort } from '../../../libs/identity-client/identity-client.port';
import { internalCallerFromEnv } from '../../../libs/internal-http/internal-fetch';
import type { PrismaService } from '../../../prisma/prisma.service';

const PROFILE_SELECT = {
  id: true,
  email: true,
  name: true,
  locale: true,
  avatarKey: true,
} as const;

type ProfileRow = {
  id: string;
  email: string;
  name: string | null;
  locale: string;
  avatarKey: string | null;
};

const toProfile = (row: ProfileRow): IdentityUserProfile => ({ ...row });

/**
 * The owner CLI's view of identity. A split billing process asks identity
 * over HTTP (`IDENTITY_CLIENT=http`). The monolith image, where this CLI runs
 * today, reads the user table it still shares; that branch goes when
 * billing's database role loses access to identity's tables.
 *
 * Bound here rather than through identity's in-process module, which billing
 * code may not import: the billing image will not contain identity.
 */
export function cliIdentityClient(prisma: PrismaService): IdentityClientPort {
  if (process.env.IDENTITY_CLIENT === 'http') {
    return new HttpIdentityClient({
      baseUrl: process.env.IDENTITY_SERVICE_URL ?? '',
      identity: internalCallerFromEnv(),
    });
  }
  return {
    authState: (userId) =>
      prisma.user.findUnique({
        where: { id: userId },
        select: { passwordChangedAt: true, sessionsRevokedAt: true },
      }),
    profilesByIds: async (ids) =>
      (
        await prisma.user.findMany({
          where: { id: { in: [...ids] } },
          select: PROFILE_SELECT,
        })
      ).map(toProfile),
    profileByEmail: async (email) => {
      const row = await prisma.user.findUnique({
        where: { email },
        select: PROFILE_SELECT,
      });
      return row ? toProfile(row) : null;
    },
  };
}
