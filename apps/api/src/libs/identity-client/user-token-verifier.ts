import { Inject, Injectable } from '@nestjs/common';

import type { AuthClaims } from '../auth-guard/auth-adapter.interface';
import type { AccessTokenSignatureVerifier } from '../auth-guard/access-token-claims';
import { verifyEdDsaSignature } from '../auth-guard/eddsa-signature';
import {
  verifyAccessToken,
  type VerifyAccessTokenOptions,
} from '../auth-guard/verify-access-token';
import {
  IDENTITY_CLIENT,
  type IdentityClientPort,
} from './identity-client.port';
import { JwksKeyCache } from './jwks-key-cache';

/**
 * Verifies a user's access token in a service that is not identity: the
 * shared rule, EdDSA only, against identity's published keys, with the
 * revocation state read from identity. This service holds no secret that
 * could sign or verify an HS256 token, so none is accepted here. An outage
 * of identity is `IdentityUnavailableError` (503), never a 401.
 */
@Injectable()
export class UserTokenVerifier implements AccessTokenSignatureVerifier {
  constructor(
    private readonly keys: JwksKeyCache,
    @Inject(IDENTITY_CLIENT) private readonly identity: IdentityClientPort,
  ) {}

  verifySignature(token: string): Promise<unknown> {
    return verifyEdDsaSignature(token, (kid) => this.keys.keyFor(kid));
  }

  verify(
    token: string,
    options?: VerifyAccessTokenOptions,
  ): Promise<AuthClaims> {
    return verifyAccessToken(
      this,
      token,
      (id) => this.identity.authState(id),
      options,
    );
  }
}
