import { Module } from '@nestjs/common';
import { AuthGuardModule } from './libs/auth-guard/auth-guard.module';
import { CommonModule } from './libs/common/common.module';
import { AppConfigModule } from './libs/common/config/app-config.module';
import { HealthModule } from './libs/health/health.module';
import { MetaModule } from './libs/health/meta/meta.module';
import { StorageModule } from './libs/storage/storage.module';
import { DatabaseModeModule } from './libs/common/prisma/database-mode.module';
import { PrismaModule } from './prisma/prisma.module';
import { BillingServiceModule } from './services/billing/billing-service.module';
import { InProcessCreditLedgerClientModule } from './services/billing/credits/in-process-credit-ledger-client.module';
import { ConferenceServiceModule } from './services/conference/conference-service.module';
import { IdentityServiceModule } from './services/identity/identity-service.module';
import { InProcessIdentityClientModule } from './services/identity/internal/in-process-identity-client.module';
import { AuthModule } from './services/identity/auth/auth.module';
import { RealtimeTranslateServiceModule } from './services/realtime-translate/realtime-translate-service.module';
import { WorkspaceServiceModule } from './services/workspace/workspace-service.module';

/**
 * The monolith: all five services composed in one process, talking in-process.
 * Imports only — no controllers or providers registered here.
 * AppConfigModule and PrismaModule are @Global so they need not be re-imported by feature modules.
 */
@Module({
  imports: [
    AppConfigModule,
    // Every service's Prisma client on DATABASE_URL, tables in `public`.
    DatabaseModeModule.forRoot('monolith'),
    PrismaModule,
    CommonModule,
    // The global guard and the throttler root, verifying through identity's
    // AUTH_ADAPTER binding. Once per composition root.
    AuthGuardModule.forRoot({ adapter: AuthModule }),
    IdentityServiceModule,
    // IDENTITY_CLIENT for workspace and billing, answered by identity in this
    // process. A split service binds it over HTTP.
    InProcessIdentityClientModule,
    WorkspaceServiceModule,
    StorageModule,
    RealtimeTranslateServiceModule,
    ConferenceServiceModule,
    BillingServiceModule,
    // CREDIT_LEDGER_CLIENT for the meter, minutes and translate, bound to
    // billing's ledger in this process. A split service binds it over HTTP.
    InProcessCreditLedgerClientModule,
    HealthModule,
    MetaModule,
  ],
})
export class AppModule {}
