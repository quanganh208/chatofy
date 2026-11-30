import { Module } from '@nestjs/common';

import { AUTH_ADAPTER } from '../auth-guard/auth-adapter.interface';
import { IDENTITY_JWKS_SOURCE } from './http-identity-client.module';
import { JwksKeyCache, type JwksSource } from './jwks-key-cache';
import { RemoteAuthAdapter } from './remote-auth.adapter';
import { UserTokenVerifier } from './user-token-verifier';

/**
 * The adapter module a split service other than identity passes to
 * `AuthGuardModule.forRoot`. Needs `HttpIdentityClientModule` (global) for
 * `IDENTITY_CLIENT` and identity's keys. Holds no signing secret: tokens are
 * verified against identity's public Ed25519 key only.
 */
@Module({
  providers: [
    {
      provide: JwksKeyCache,
      inject: [IDENTITY_JWKS_SOURCE],
      useFactory: (source: JwksSource) => new JwksKeyCache(source),
    },
    UserTokenVerifier,
    { provide: AUTH_ADAPTER, useClass: RemoteAuthAdapter },
  ],
  exports: [AUTH_ADAPTER, UserTokenVerifier],
})
export class RemoteAuthModule {}
