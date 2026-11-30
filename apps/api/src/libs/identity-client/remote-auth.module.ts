import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';

import { AUTH_ADAPTER } from '../auth-guard/auth-adapter.interface';
import type { Env } from '../common/config/env.schema';
import { RemoteAuthAdapter } from './remote-auth.adapter';
import { UserTokenVerifier } from './user-token-verifier';

/**
 * The adapter module a split service other than identity passes to
 * `AuthGuardModule.forRoot`. Needs `IDENTITY_CLIENT` bound globally
 * (`HttpIdentityClientModule`). Verifies with the same key identity signs
 * with until access tokens move to a key pair only identity holds.
 */
@Module({
  imports: [
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        secret: config.get('AUTH_JWT_SECRET', { infer: true }),
      }),
    }),
  ],
  providers: [
    UserTokenVerifier,
    { provide: AUTH_ADAPTER, useClass: RemoteAuthAdapter },
  ],
  exports: [AUTH_ADAPTER, UserTokenVerifier],
})
export class RemoteAuthModule {}
