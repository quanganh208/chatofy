import { Global, Module } from '@nestjs/common';

import {
  internalCallerFromEnv,
  requiredServiceUrl,
} from '../internal-http/internal-fetch';
import { CREDIT_LEDGER_CLIENT } from './credit-ledger-client.port';
import { HttpCreditLedger } from './http-credit-ledger';

/**
 * `CREDIT_LEDGER_CLIENT` over billing's internal API, for a split service.
 * Reads `BILLING_SERVICE_URL` and this service's caller token from the raw
 * environment; the factory throws at boot when either is missing. The rest of
 * a split service's env is `requireSplitEnv`'s job, which nothing calls until
 * each split service boots from its own entrypoint.
 */
@Global()
@Module({
  providers: [
    {
      provide: CREDIT_LEDGER_CLIENT,
      useFactory: () =>
        new HttpCreditLedger({
          baseUrl: requiredServiceUrl('BILLING_SERVICE_URL'),
          identity: internalCallerFromEnv(),
        }),
    },
  ],
  exports: [CREDIT_LEDGER_CLIENT],
})
export class HttpCreditLedgerModule {}
