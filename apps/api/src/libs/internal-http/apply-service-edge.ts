import type { INestApplication } from '@nestjs/common';

import { requestCredentialMiddleware } from '../credit-ledger-client/request-credential';
import { createInternalPathMiddleware } from './internal-path.middleware';

/**
 * The middleware every entrypoint mounts, in order, before routing:
 *
 * 1. the `/internal` path gate, so no spelling of an internal path reaches a
 *    router without a valid caller token;
 * 2. the request-credential scope, so a ledger call made while serving a
 *    request carries the acting user's token to billing.
 *
 * `app.use`, not `forRoutes`, for the reason `requestIdMiddleware` gives.
 */
export function applyServiceEdge(app: INestApplication): void {
  app.use(createInternalPathMiddleware());
  app.use(requestCredentialMiddleware);
}
