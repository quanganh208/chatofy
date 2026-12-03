import { Logger, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';

import {
  loadAccessTokenSigningKey,
  type AccessTokenSigningKey,
} from '../../../libs/auth-guard/access-token-keys';
import type { Env } from '../../../libs/common/config/env.schema';

/**
 * Identity's access-token key: the Ed25519 key every access token is signed
 * with, EdDSA being the only algorithm one is ever signed or verified under.
 * Identity alone holds this. `AUTH_JWT_SECRET` is NOT an access-token key: it
 * only derives the purpose-token keys (see purpose-token.ts).
 */
export class AccessTokenKeyring {
  constructor(readonly signingKey: AccessTokenSigningKey) {}

  /**
   * From the validated env. Throws, stopping the boot, when no key is
   * configured: a process that signs access tokens cannot run without one,
   * and there is no other algorithm to fall back to.
   */
  static fromConfig(config: ConfigService<Env, true>): AccessTokenKeyring {
    const raw = config.get('AUTH_JWT_PRIVATE_KEY', { infer: true });
    if (!raw) {
      throw new Error(
        'AUTH_JWT_PRIVATE_KEY must be set: access tokens are signed EdDSA ' +
          'only (generate one with scripts/generate-jwt-keypair.mts)',
      );
    }
    const key = loadAccessTokenSigningKey(raw);
    new Logger(AccessTokenKeyring.name).log(
      `access tokens signed with EdDSA; kid ${key.kid}`,
    );
    return new AccessTokenKeyring(key);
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
