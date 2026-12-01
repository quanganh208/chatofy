import {
  identityAuthStateResponseSchema,
  identityJwksSchema,
  identityUserLookupResponseSchema,
  type IdentityJwks,
  type IdentityUserProfile,
} from '@chatofy/types/internal';
import type { z } from 'zod';

import type { TokenRevocationState } from '../auth-guard/verify-access-token';
import {
  internalRequest,
  InternalTransportError,
  type InternalCallerIdentity,
  type InternalResponse,
} from '../internal-http/internal-fetch';
import type { IdentityClientPort } from './identity-client.port';
import { IdentityUnavailableError } from './identity-unavailable.error';

/**
 * Identity answers from one indexed read; past this an ATTEMPT is given up.
 * The budget is per attempt, not per call: see {@link IDENTITY_ATTEMPTS}.
 */
export const IDENTITY_TIMEOUT_MS = 1_500;

/**
 * Every call here is a read, so a call that got no answer is tried once more.
 *
 * Why not a longer timeout instead: a caller on another site resolves
 * identity's name through cluster DNS across the tunnel, over UDP. When one of
 * those packets is lost, musl resends it only after 2.5 s, so that lookup
 * takes ~2.6 s while the next one takes ~140 ms. A second attempt with a fresh
 * lookup answers in ~1.7 s in total. A 3 s timeout would answer in ~2.6 s with
 * almost no margin, and would never cover a stale keep-alive socket being
 * reset. A real outage costs both designs the same 3 s.
 */
export const IDENTITY_ATTEMPTS = 2;

export interface HttpIdentityClientOptions {
  baseUrl: string;
  identity: InternalCallerIdentity;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

/**
 * Identity over its internal API. A user who is gone is a 2xx whose data is
 * `null`; EVERY non-2xx — a 404 from the path gate on a bad token included —
 * a timeout, a refused connection or an answer that does not parse is
 * `IdentityUnavailableError`, so neither an outage nor a misconfiguration can
 * read as a revocation.
 */
export class HttpIdentityClient implements IdentityClientPort {
  constructor(private readonly options: HttpIdentityClientOptions) {}

  async authState(userId: string): Promise<TokenRevocationState | null> {
    const res = await this.call(
      'GET',
      `/internal/identity/users/${encodeURIComponent(userId)}/auth-state`,
    );
    const state = this.parse(res, identityAuthStateResponseSchema);
    if (state === null) return null;
    return {
      passwordChangedAt: state.passwordChangedAt
        ? new Date(state.passwordChangedAt)
        : null,
      sessionsRevokedAt: state.sessionsRevokedAt
        ? new Date(state.sessionsRevokedAt)
        : null,
    };
  }

  async profilesByIds(ids: readonly string[]): Promise<IdentityUserProfile[]> {
    if (ids.length === 0) return [];
    const res = await this.call('POST', '/internal/identity/users/lookup', {
      ids: [...ids],
    });
    return this.parse(res, identityUserLookupResponseSchema).users;
  }

  async profileByEmail(email: string): Promise<IdentityUserProfile | null> {
    const res = await this.call('POST', '/internal/identity/users/lookup', {
      email,
    });
    return this.parse(res, identityUserLookupResponseSchema).users[0] ?? null;
  }

  /** Identity's public signing keys (see `JwksKeyCache`). */
  async jwks(): Promise<IdentityJwks> {
    const res = await this.call('GET', '/internal/identity/jwks');
    return this.parse(res, identityJwksSchema);
  }

  private async call(
    method: 'GET' | 'POST',
    path: string,
    body?: unknown,
  ): Promise<InternalResponse> {
    // Only a call that got NO answer is retried. An answer, whatever its
    // status, is returned for `parse` to map; a 5xx is not tried again.
    let lastError: InternalTransportError | undefined;
    for (let attempt = 0; attempt < IDENTITY_ATTEMPTS; attempt += 1) {
      try {
        return await internalRequest(
          {
            baseUrl: this.options.baseUrl,
            identity: this.options.identity,
            timeoutMs: this.options.timeoutMs ?? IDENTITY_TIMEOUT_MS,
            ...(this.options.fetchImpl
              ? { fetchImpl: this.options.fetchImpl }
              : {}),
          },
          method,
          path,
          body,
        );
      } catch (err) {
        if (!(err instanceof InternalTransportError)) throw err;
        lastError = err;
      }
    }
    throw new IdentityUnavailableError(
      lastError?.message ?? 'identity did not answer',
      { cause: lastError },
    );
  }

  /** The success envelope's `data`, checked against its contract. */
  private parse<T>(res: InternalResponse, schema: z.ZodType<T>): T {
    if (res.status < 200 || res.status >= 300) {
      throw new IdentityUnavailableError(`identity answered ${res.status}`);
    }
    const data = (res.body as { data?: unknown } | null)?.data;
    const parsed = schema.safeParse(data);
    if (!parsed.success) {
      throw new IdentityUnavailableError(
        'identity answered outside its contract',
      );
    }
    return parsed.data;
  }
}
