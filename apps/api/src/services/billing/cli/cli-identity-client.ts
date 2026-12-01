import { HttpIdentityClient } from '../../../libs/identity-client/http-identity-client';
import type { IdentityClientPort } from '../../../libs/identity-client/identity-client.port';
import {
  internalCallerFromEnv,
  requiredServiceUrl,
} from '../../../libs/internal-http/internal-fetch';
import { CliRefusal } from './cli-prod-guard';

/**
 * The owner CLI's view of identity: identity's internal API, as the billing
 * service itself reaches it. Billing's database role cannot read identity's
 * schema, so an email resolves to an account only through identity.
 *
 * Built on first use rather than at boot, so the commands that never look an
 * account up (void, the cost report, listing payments to review) run without
 * identity's address or the caller token. In the billing pod both are already
 * in the environment (`IDENTITY_SERVICE_URL`, `SERVICE_NAME=billing`,
 * `INTERNAL_TOKEN_BILLING`).
 */
export function cliIdentityClient(
  env: NodeJS.ProcessEnv = process.env,
): IdentityClientPort {
  let client: HttpIdentityClient | null = null;
  const http = (): HttpIdentityClient => {
    if (client) return client;
    try {
      client = new HttpIdentityClient({
        baseUrl: requiredServiceUrl('IDENTITY_SERVICE_URL', env),
        identity: internalCallerFromEnv(env),
      });
    } catch (err) {
      throw new CliRefusal(
        `${err instanceof Error ? err.message : String(err)}.\n` +
          "Looking an account up by email goes through identity's internal API. " +
          'The billing pod already has IDENTITY_SERVICE_URL, SERVICE_NAME=billing ' +
          'and INTERNAL_TOKEN_BILLING; elsewhere, set them to a running identity service.',
      );
    }
    return client;
  };
  return {
    authState: (userId) => http().authState(userId),
    profilesByIds: (ids) => http().profilesByIds(ids),
    profileByEmail: (email) => http().profileByEmail(email),
  };
}
