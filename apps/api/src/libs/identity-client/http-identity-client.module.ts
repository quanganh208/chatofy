import { Global, Module } from '@nestjs/common';

import {
  internalCallerFromEnv,
  requiredServiceUrl,
} from '../internal-http/internal-fetch';
import { HttpIdentityClient } from './http-identity-client';
import { IDENTITY_CLIENT } from './identity-client.port';

/**
 * `IDENTITY_CLIENT` over identity's internal API, for a split service. Reads
 * `IDENTITY_SERVICE_URL` and this service's caller token from the raw
 * environment, which `requireSplitEnv` has already checked.
 */
@Global()
@Module({
  providers: [
    {
      provide: IDENTITY_CLIENT,
      useFactory: () =>
        new HttpIdentityClient({
          baseUrl: requiredServiceUrl('IDENTITY_SERVICE_URL'),
          identity: internalCallerFromEnv(),
        }),
    },
  ],
  exports: [IDENTITY_CLIENT],
})
export class HttpIdentityClientModule {}
