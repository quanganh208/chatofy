import { Module } from '@nestjs/common';

import { CreditsModule } from './credits/credits.module';
import { UsageModule } from './usage/usage.module';

/**
 * Billing: the credits ledger, leases and their reaper, payments, and the rows
 * that record what each paid model call cost.
 */
@Module({
  imports: [CreditsModule, UsageModule],
})
export class BillingServiceModule {}
