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
 * environment. `requireSplitEnv` checks them, but nothing calls it until each
 * split service boots from its own entrypoint, so until then a missing value
 * surfaces only on the first call.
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
