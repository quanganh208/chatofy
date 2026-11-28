import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { ThrottlerModule } from '@nestjs/throttler';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { Env } from '../../config/env.schema';
import { MailModule } from '../mail/mail.module';
import { StorageModule } from '../storage/storage.module';
import { UsersModule } from '../users/users.module';
import { RedisModule } from '../redis/redis.module';
import { JwtAuthAdapter } from './adapters/jwt-auth.adapter';
import { AuthController } from './auth.controller';
import { PasswordChangeController } from './password-change.controller';
import { ExtensionSignInController } from './extension-sign-in.controller';
import { ExtensionSignInService } from './extension-sign-in.service';
import { ExtensionSignInCodeStore } from './extension-sign-in-code.store';
import { PasswordChangeService } from './password-change.service';
import { AuthService } from './auth.service';
import { AuthMailer } from './auth-mailer';
import { PasswordHasher } from './password-hasher';
import { RegistrationService } from './registration.service';
import { PasswordResetService } from './password-reset.service';
import { SessionRefreshService } from './session-refresh.service';
import { GoogleTokenVerifier } from './google-token-verifier';
import { PurposeTokenService } from './purpose-token';
import { SessionTerminator } from './session-terminator';
import { RefreshTokenStore } from './refresh/refresh-token.store';
import { ACCESS_TOKEN_TTL_SECONDS } from './auth.service';
import { AUTH_ADAPTER } from './interfaces/auth-adapter.interface';

/**
 * The API's identity authority: it hashes passwords, signs its own access
 * tokens, and verifies them again on the way back in.
 *
 * AUTH_ADAPTER stays the seam every consumer imports, so swapping to a hosted
 * provider later reaches this binding and nothing else.
 *
 * The global guard lives here too, so every route requires a token unless it
 * carries @Public(). There is no "auth off" mode to fall back to.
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
    // For AVATAR_STORAGE, the only thing StorageModule exports. Which
    // implementation binds — R2 or the disabled one — is decided there from
    // configuration, so nothing in this module branches on whether R2 is set up.
    StorageModule,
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
    // Registered without a global guard: the throttle applies only where a
    // route asks for it with @Throttle. That is the auth routes, the
    // conversation write and list, and minutes generation — each of which mounts
    // `ThrottlerGuard` on its own controller. A blanket limit here would land on
    // the audio frame path.
    //
    // SINGLE-INSTANCE. The default storage is this process's memory, so every
    // limit below is per replica and resets on restart. Running two of these
    // doubles each ceiling — the per-route numbers are chosen assuming one — so
    // horizontal scaling needs a shared store first. (This note used to cite a
    // dead sessions module as the precedent for that swap; the module has been
    // deleted, so the requirement is stated here rather than pointed at.)
    ThrottlerModule.forRoot({
      // Phrased for a client, not as a class name: the exception's default
      // message reaches the error envelope verbatim, and "ThrottlerException:
      // Too Many Requests" is an implementation detail leaking into a contract.
      errorMessage: 'Too many requests — try again shortly',
      throttlers: [{ name: 'default', limit: 60, ttl: 60_000 }],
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
    AuthMailer,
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
    { provide: AUTH_ADAPTER, useClass: JwtAuthAdapter },
    // Registered HERE, not in CommonModule. CommonModule has no `imports` and
    // AuthModule is not @Global, so a guard registered there could never
    // resolve AUTH_ADAPTER. Registering it in the module that owns the token
    // keeps auth's DI surface narrow instead of making it global.
    { provide: APP_GUARD, useClass: JwtAuthGuard },
  ],
  // AuthMailer: the team invite mail reuses the configured-origin link
  // builder. Never build mail links from request headers.
  exports: [AUTH_ADAPTER, AuthService, SessionTerminator, AuthMailer],
})
export class AuthModule {}
