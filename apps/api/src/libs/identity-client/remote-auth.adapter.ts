import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';

import type {
  AuthAdapter,
  AuthClaims,
  UserIdentity,
} from '../auth-guard/auth-adapter.interface';
import {
  IDENTITY_CLIENT,
  profileById,
  type IdentityClientPort,
} from './identity-client.port';
import { UserTokenVerifier } from './user-token-verifier';

/**
 * `AUTH_ADAPTER` in a service that is not identity. It verifies, it never
 * signs: there is no `issueToken`, so only identity can mint a token.
 */
@Injectable()
export class RemoteAuthAdapter implements AuthAdapter {
  constructor(
    private readonly verifier: UserTokenVerifier,
    @Inject(IDENTITY_CLIENT) private readonly identity: IdentityClientPort,
  ) {}

  verifyToken(token: string): Promise<AuthClaims> {
    return this.verifier.verify(token);
  }

  async getUser(userId: string): Promise<UserIdentity> {
    const profile = await profileById(this.identity, userId);
    if (!profile) throw new UnauthorizedException('Invalid token');
    return {
      id: profile.id,
      email: profile.email,
      ...(profile.name === null ? {} : { name: profile.name }),
    };
  }
}
