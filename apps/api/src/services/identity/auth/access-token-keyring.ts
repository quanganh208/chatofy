import { Logger, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';

import {
  loadAccessTokenSigningKey,
  resolveAccessTokenSignAlg,
  type AccessTokenSignAlg,
  type AccessTokenSigningKey,
} from '../../../libs/auth-guard/access-token-keys';
import type { Env } from '../../../libs/common/config/env.schema';

/**
 * Identity's access-token keys: the Ed25519 signing key when one is
 * configured, and the algorithm new tokens are signed with. Identity alone
 * holds this; the HS256 secret stays in JwtModule beside it for purpose
 * tokens and for the HS256 access tokens still live during the move.
 */
export class AccessTokenKeyring {
  constructor(
    readonly signingKey: AccessTokenSigningKey | null,
    readonly signAlg: AccessTokenSignAlg,
  ) {}

  /** From the validated env; throws (stopping the boot) on EdDSA without a key. */
  static fromConfig(config: ConfigService<Env, true>): AccessTokenKeyring {
    const raw = config.get('AUTH_JWT_PRIVATE_KEY', { infer: true });
    const key = raw ? loadAccessTokenSigningKey(raw) : null;
    const alg = resolveAccessTokenSignAlg(
      config.get('AUTH_JWT_SIGN_ALG', { infer: true }),
      key,
    );
    // Once per boot: the evidence the HS256 drop date is counted from.
    new Logger(AccessTokenKeyring.name).log(
      `access tokens signed with ${alg}${key ? `; EdDSA kid ${key.kid}` : ''}`,
    );
    return new AccessTokenKeyring(key, alg);
  }
}

/** Provides the keyring to identity's auth module and its internal JWKS route. */
@Module({
  imports: [ConfigModule],
  providers: [
    {
      provide: AccessTokenKeyring,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) =>
        AccessTokenKeyring.fromConfig(config),
    },
  ],
  exports: [AccessTokenKeyring],
})
export class AccessTokenKeyringModule {}
