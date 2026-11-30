import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

import type { AuthClaims } from '../auth-guard/auth-adapter.interface';
import {
  verifyAccessToken,
  type VerifyAccessTokenOptions,
} from '../auth-guard/verify-access-token';
import {
  IDENTITY_CLIENT,
  type IdentityClientPort,
} from './identity-client.port';

/**
 * Verifies a user's access token in a service that is not identity: the
 * shared rule, with the revocation state read from identity. An outage there
 * is `IdentityUnavailableError` (503), never a 401.
 */
@Injectable()
export class UserTokenVerifier {
  constructor(
    private readonly jwt: JwtService,
    @Inject(IDENTITY_CLIENT) private readonly identity: IdentityClientPort,
  ) {}

  verify(
    token: string,
    options?: VerifyAccessTokenOptions,
  ): Promise<AuthClaims> {
    return verifyAccessToken(
      this.jwt,
      token,
      (id) => this.identity.authState(id),
      options,
    );
  }
}
