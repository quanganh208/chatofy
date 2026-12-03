import { type DynamicModule, Module, type Type } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';

import { JwtAuthGuard } from './jwt-auth.guard';

export interface AuthGuardModuleOptions {
  /**
   * The module that exports `AUTH_ADAPTER`. The guard verifies tokens through
   * that port and nothing else, so this lib never imports a service: each
   * composition root says which binding it runs with.
   */
  adapter: Type<unknown> | DynamicModule;
}

/**
 * The request-side auth root: the global `JwtAuthGuard` and the throttler root.
 *
 * Every route requires a token unless it carries @Public(); there is no
 * "auth off" mode to fall back to. Import this once per composition root — the
 * monolith's `AppModule` today, each service's own app root once services
 * boot alone. A process without it would serve every route unauthenticated.
 *
 * Global, and it re-exports the adapter module, so `AUTH_ADAPTER` reaches every
 * module that verifies a token itself (the socket gateways) without any of them
 * importing identity.
 */
@Module({})
export class AuthGuardModule {
  static forRoot(options: AuthGuardModuleOptions): DynamicModule {
    return {
      module: AuthGuardModule,
      global: true,
      imports: [
        options.adapter,
        // Registered without a global guard: the throttle applies only where a
        // route asks for it with @Throttle. That is the auth routes, the
        // conversation write and list, and minutes generation — each of which
        // mounts `ThrottlerGuard` on its own controller. A blanket limit here
        // would land on the audio frame path.
        //
        // SINGLE-INSTANCE. The default storage is this process's memory, so
        // every limit is per replica and resets on restart. Running two of
        // these doubles each ceiling — the per-route numbers are chosen
        // assuming one — so horizontal scaling needs a shared store first.
        ThrottlerModule.forRoot({
          // Phrased for a client, not as a class name: the exception's default
          // message reaches the error envelope verbatim, and "ThrottlerException:
          // Too Many Requests" is an implementation detail leaking into a contract.
          errorMessage: 'Too many requests — try again shortly',
          throttlers: [{ name: 'default', limit: 60, ttl: 60_000 }],
        }),
      ],
      providers: [{ provide: APP_GUARD, useClass: JwtAuthGuard }],
      exports: [options.adapter],
    };
  }
}
