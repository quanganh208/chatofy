import { Module } from '@nestjs/common';

import { CreditsModule } from '../credits/credits.module';
import { BillingLedgerInternalController } from './billing-ledger-internal.controller';
import { LedgerReplayCache } from './ledger-replay-cache';

/**
 * Billing's internal API. Imported ONLY by the split billing root
 * (`billing-app.module.ts`); needs `UserTokenVerifier`, which that root's
 * `RemoteAuthModule` provides through the global guard root.
 */
@Module({
  imports: [CreditsModule],
  controllers: [BillingLedgerInternalController],
  providers: [
    { provide: LedgerReplayCache, useFactory: () => new LedgerReplayCache() },
  ],
})
export class BillingInternalModule {}
