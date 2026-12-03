import { Global, Module } from '@nestjs/common';

import {
  internalCallerFromEnv,
  requiredServiceUrl,
} from '../internal-http/internal-fetch';
import { HttpIdentityClient } from './http-identity-client';
import { IDENTITY_CLIENT } from './identity-client.port';
import type { JwksSource } from './jwks-key-cache';

/** Identity's public signing keys, read over the same client. */
export const IDENTITY_JWKS_SOURCE = Symbol('IDENTITY_JWKS_SOURCE');

/**
 * `IDENTITY_CLIENT` over identity's internal API, for a split service. Reads
 * `IDENTITY_SERVICE_URL` and this service's caller token from the raw
 * environment; the factory throws at boot when either is missing. The rest of
 * a split service's env is `requireSplitEnv`'s job, which nothing calls until
 * each split service boots from its own entrypoint.
 */
@Global()
@Module({
  providers: [
    {
      provide: HttpIdentityClient,
      useFactory: () =>
        new HttpIdentityClient({
          baseUrl: requiredServiceUrl('IDENTITY_SERVICE_URL'),
          identity: internalCallerFromEnv(),
        }),
    },
    { provide: IDENTITY_CLIENT, useExisting: HttpIdentityClient },
    {
      provide: IDENTITY_JWKS_SOURCE,
      inject: [HttpIdentityClient],
      useFactory:
        (client: HttpIdentityClient): JwksSource =>
        () =>
          client.jwks(),
    },
  ],
  exports: [IDENTITY_CLIENT, IDENTITY_JWKS_SOURCE],
})
export class HttpIdentityClientModule {}
