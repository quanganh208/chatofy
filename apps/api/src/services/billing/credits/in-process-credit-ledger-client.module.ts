import { Global, Module } from '@nestjs/common';

import {
  CREDIT_LEDGER_CLIENT,
  type CreditLedgerClientPort,
} from '../../../libs/credit-ledger-client/credit-ledger-client.port';
import { CREDIT_LEDGER, type CreditLedgerPort } from './credit-ledger.port';
import { CreditsModule } from './credits.module';

/**
 * `CREDIT_LEDGER_CLIENT` bound to billing's own ledger, for a process that runs
 * billing beside its callers: the monolith. Global, so the meter, minutes and
 * the translate controller reach the ledger without importing billing. A split
 * service binds the same token to `HttpCreditLedger` instead.
 *
 * Exposes only the client half: `grant` stays inside billing.
 */
@Global()
@Module({
  imports: [CreditsModule],
  providers: [
    {
      provide: CREDIT_LEDGER_CLIENT,
      inject: [CREDIT_LEDGER],
      useFactory: (ledger: CreditLedgerPort): CreditLedgerClientPort => ({
        balance: (userId) => ledger.balance(userId),
        debit: (input) => ledger.debit(input),
        refund: (input) => ledger.refund(input),
        openLease: (userId, want) => ledger.openLease(userId, want),
        extendLease: (leaseId, want) => ledger.extendLease(leaseId, want),
        settleLease: (input) => ledger.settleLease(input),
        closeLease: (leaseId) => ledger.closeLease(leaseId),
      }),
    },
  ],
  exports: [CREDIT_LEDGER_CLIENT],
})
export class InProcessCreditLedgerClientModule {}
