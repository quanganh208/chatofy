import { Module } from '@nestjs/common';

import { AuthGuardModule } from '../../libs/auth-guard/auth-guard.module';
import { CommonModule } from '../../libs/common/common.module';
import { AppConfigModule } from '../../libs/common/config/app-config.module';
import { HealthModule } from '../../libs/health/health.module';
import { MetaModule } from '../../libs/health/meta/meta.module';
import { PrismaModule } from '../../prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { IdentityServiceModule } from './identity-service.module';
import { IdentityInternalModule } from './internal/identity-internal.module';
import { StreamRevokePublisherModule } from '../../libs/session-revocation/stream-revoke-publisher';

/**
 * Identity as its own process: its public routes, and the internal API every
 * other service reads auth state and profiles from. The only root that signs
 * tokens, and the only one whose `AUTH_ADAPTER` reads the user table itself.
 */
@Module({
  imports: [
    // Identity holds no sockets: a revoke reaches the services that do as
    // an event, after the database stamp that refuses the old tokens.
    StreamRevokePublisherModule,
    AppConfigModule,
    PrismaModule,
    CommonModule,
    AuthGuardModule.forRoot({ adapter: AuthModule }),
    IdentityServiceModule,
    IdentityInternalModule,
    HealthModule,
    MetaModule,
  ],
})
export class IdentityAppModule {}
