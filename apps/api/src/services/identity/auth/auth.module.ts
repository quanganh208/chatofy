import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { Env } from '../../../libs/common/config/env.schema';
import { MailLinksModule } from '../../../libs/mail/mail-links.module';
import { MailModule } from '../../../libs/mail/mail.module';
import { StorageModule } from '../../../libs/storage/storage.module';
import { UsersModule } from '../users/users.module';
import { RedisModule } from '../../../libs/redis/redis.module';
import { JwtAuthAdapter } from './adapters/jwt-auth.adapter';
import { AccessTokenKeyringModule } from './access-token-keyring';
import { AuthController } from './auth.controller';
import { PasswordChangeController } from './password-change.controller';
import { ExtensionSignInController } from './extension-sign-in.controller';
import { ExtensionSignInService } from './extension-sign-in.service';
import { ExtensionSignInCodeStore } from './extension-sign-in-code.store';
import { PasswordChangeService } from './password-change.service';
import { AuthService } from './auth.service';
import { PasswordHasher } from './password-hasher';
import { RegistrationService } from './registration.service';
import { PasswordResetService } from './password-reset.service';
import { SessionRefreshService } from './session-refresh.service';
import { GoogleTokenVerifier } from './google-token-verifier';
import { PurposeTokenService } from './purpose-token';
import { SessionTerminator } from './session-terminator';
import { RefreshTokenStore } from './refresh/refresh-token.store';
import { ACCESS_TOKEN_TTL_SECONDS } from './auth.service';
import { AUTH_ADAPTER } from '../../../libs/auth-guard/auth-adapter.interface';

/**
 * The API's identity authority: it hashes passwords, signs its own access
 * tokens, and verifies them again on the way back in.
 *
 * AUTH_ADAPTER stays the seam every consumer imports, so swapping to a hosted
 * provider later reaches this binding and nothing else.
 *
 * The global guard that enforces it is `AuthGuardModule`, which the
 * composition root imports with this module as the adapter.
 */
@Module({
  imports: [
    UsersModule,
    // For REDIS_CLIENT, the only thing RedisModule exports. Imported HERE and
    // nowhere else: refresh-token families and extension sign-in codes are the
    // only Redis consumers, both inside auth, and a second importing module
    // would give two owners to one connection.
    RedisModule,
    // Register, forgot and reset all mail a link. Imported for MAIL_SENDER, the
    // only thing MailModule exports — the cooldown and the send budget live
    // inside the instance bound to it, so there is no unguarded sender to reach.
    MailModule,
    // AuthMailer: the link builder and detached dispatch the flows mail through.
    MailLinksModule,
    // For AVATAR_STORAGE, the only thing StorageModule exports. Which
    // implementation binds — R2 or the disabled one — is decided there from
    // configuration, so nothing in this module branches on whether R2 is set up.
    StorageModule,
    // The Ed25519 signing key and the algorithm new access tokens use.
    AccessTokenKeyringModule,
    // AUTH_JWT_SECRET: purpose tokens, and HS256 access tokens while they are
    // still signed or still live.
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        secret: config.get('AUTH_JWT_SECRET', { infer: true }),
        // Seconds, so this and AuthService's `expiresAt` are the same number
        // rather than two spellings of one lifetime that can drift apart.
        signOptions: { expiresIn: ACCESS_TOKEN_TTL_SECONDS },
      }),
    }),
  ],
  controllers: [
    AuthController,
    PasswordChangeController,
    ExtensionSignInController,
  ],
  providers: [
    // Three flow services rather than one: signing in, registering, and
    // recovering share hashing, mailing and address folding — the three
    // collaborators above them — and nothing else. Splitting them is what keeps
    // each flow's reasoning next to the flow instead of in one file nobody reads
    // top to bottom.
    AuthService,
    RegistrationService,
    PasswordResetService,
    // The fourth: renewing one. Shares only token minting with signing in, and
    // owns the gate that stops a refresh token resurrecting a session a
    // password reset killed.
    SessionRefreshService,
    // The fifth: a signed-in user replacing their password. Revokes like a reset,
    // then mints the asking device a replacement session through AuthService.
    PasswordChangeService,
    // The sixth: signing the browser extension in through the web with a
    // one-time PKCE code. Mints the session through AuthService like login.
    ExtensionSignInService,
    // Its code store is the second Redis consumer, beside RefreshTokenStore.
    // Not exported, for the same reason: only the flow may spend a code.
    ExtensionSignInCodeStore,
    PasswordHasher,
    GoogleTokenVerifier,
    PurposeTokenService,
    // Exported so a transport can register with it. AuthService injects it to
    // end a user's live connections when their password changes; the transport
    // that actually holds sockets registers itself from the other side.
    SessionTerminator,
    // The only class that talks to Redis about refresh tokens. Not exported: a caller reaching past
    // the flow services to rotate a token directly would bypass the
    // password-change gate that makes rotation safe.
    RefreshTokenStore,
    // The binding the global guard verifies through. The guard itself and
    // the throttler root are `AuthGuardModule` (libs/auth-guard), imported by
    // the composition root with this module as its adapter.
    { provide: AUTH_ADAPTER, useClass: JwtAuthAdapter },
  ],
  exports: [AUTH_ADAPTER, AuthService, SessionTerminator],
})
export class AuthModule {}
