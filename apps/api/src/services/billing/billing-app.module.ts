import { Module } from '@nestjs/common';

import { AuthGuardModule } from '../../libs/auth-guard/auth-guard.module';
import { CommonModule } from '../../libs/common/common.module';
import { AppConfigModule } from '../../libs/common/config/app-config.module';
import { HealthModule } from '../../libs/health/health.module';
import { MetaModule } from '../../libs/health/meta/meta.module';
import { HttpIdentityClientModule } from '../../libs/identity-client/http-identity-client.module';
import { RemoteAuthModule } from '../../libs/identity-client/remote-auth.module';
import { PrismaModule } from '../../prisma/prisma.module';
import { BillingServiceModule } from './billing-service.module';
import { BillingInternalModule } from './internal/billing-internal.module';
import { LlmCallConsumerModule } from './usage/llm-call-consumer.module';

/**
 * Billing as its own process: the ledger, payments and usage records, and the
 * internal ledger API the metered services call. Users are verified against
 * identity over HTTP; billing never signs a token.
 */
@Module({
  imports: [
    AppConfigModule,
    PrismaModule,
    CommonModule,
    HttpIdentityClientModule,
    AuthGuardModule.forRoot({ adapter: RemoteAuthModule }),
    BillingServiceModule,
    BillingInternalModule,
    LlmCallConsumerModule,
    HealthModule,
    MetaModule,
  ],
})
export class BillingAppModule {}
