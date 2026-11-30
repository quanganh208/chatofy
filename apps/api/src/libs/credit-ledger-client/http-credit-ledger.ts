import { randomUUID } from 'node:crypto';

import {
  LEDGER_OPERATIONS,
  type LedgerOperation,
} from '@chatofy/types/internal';
import type { z } from 'zod';

import {
  internalRequest,
  InternalTransportError,
  type InternalCallerIdentity,
} from '../internal-http/internal-fetch';
import {
  LedgerUnavailableError,
  type CloseState,
  type CreditLedgerClientPort,
  type DebitInput,
  type DebitResult,
  type LeaseState,
  type LedgerBalance,
  type NotOpen,
  type RefundInput,
  type RefundResult,
  type SettleInput,
  type SettleState,
} from './credit-ledger-client.port';
import { requestCredential } from './request-credential';

/**
 * Above billing's own transaction budget (2 s to start, 5 s to run), so a slow
 * but successful write is never reported as an outage.
 */
export const LEDGER_TIMEOUT_MS = 8_000;

/** The header a user-bound ledger call forwards the acting user's token in. */
export const USER_TOKEN_HEADER = 'x-user-token';

export interface HttpCreditLedgerOptions {
  baseUrl: string;
  identity: InternalCallerIdentity;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

type Result<O extends LedgerOperation> = z.infer<
  (typeof LEDGER_OPERATIONS)[O]['result']
>;

/**
 * Billing's ledger over its internal API, for a service that does not run
 * billing.
 *
 * - No answer (timeout, refused, reset), a 5xx, or an answer outside the
 *   contract is `LedgerUnavailableError`, exactly as the Prisma ledger reports
 *   a database it cannot reach; a 400 is the `RangeError` it throws for a
 *   malformed amount.
 * - A call that carries an idempotency key is retried once on no answer, with
 *   the SAME key, so a write the first attempt made is replayed, not repeated.
 *   `open-lease` and `extend-lease` have no key on the port, so one is minted
 *   per call here.
 * - `debit` and `open-lease` forward the acting user's access token; billing
 *   refuses either when the token's subject is not the body's `userId`.
 */
export class HttpCreditLedger implements CreditLedgerClientPort {
  constructor(private readonly options: HttpCreditLedgerOptions) {}

  async balance(userId: string): Promise<LedgerBalance> {
    const result = await this.call('balance', { userId }, { retry: true });
    return {
      ...result,
      planResetsAt: result.planResetsAt ? new Date(result.planResetsAt) : null,
    };
  }

  debit(input: DebitInput): Promise<DebitResult> {
    return this.call('debit', input, { retry: true, userBound: true });
  }

  refund(input: RefundInput): Promise<RefundResult> {
    return this.call('refund', input, { retry: true });
  }

  openLease(userId: string, want: number): Promise<LeaseState> {
    return this.call(
      'open-lease',
      { userId, want, idempotencyKey: randomUUID() },
      { retry: true, userBound: true },
    );
  }

  extendLease(leaseId: string, want: number): Promise<LeaseState | NotOpen> {
    return this.call(
      'extend-lease',
      { leaseId, want, idempotencyKey: randomUUID() },
      { retry: true },
    );
  }

  settleLease(input: SettleInput): Promise<SettleState | NotOpen> {
    return this.call('settle-lease', input, {
      retry: input.idempotencyKey !== undefined,
    });
  }

  closeLease(leaseId: string): Promise<CloseState | NotOpen> {
    return this.call('close-lease', { leaseId }, { retry: false });
  }

  private async call<O extends LedgerOperation>(
    operation: O,
    body: unknown,
    policy: { retry: boolean; userBound?: boolean },
  ): Promise<Result<O>> {
    const headers: Record<string, string> = {};
    if (policy.userBound) {
      const credential = requestCredential.current();
      if (credential) headers[USER_TOKEN_HEADER] = credential.accessToken;
    }
    const attempts = policy.retry ? 2 : 1;
    let lastError: unknown;
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      let res;
      try {
        res = await internalRequest(
          {
            baseUrl: this.options.baseUrl,
            identity: this.options.identity,
            timeoutMs: this.options.timeoutMs ?? LEDGER_TIMEOUT_MS,
            headers,
            ...(this.options.fetchImpl
              ? { fetchImpl: this.options.fetchImpl }
              : {}),
          },
          'POST',
          `/internal/billing/ledger/${operation}`,
          body,
        );
      } catch (err) {
        if (!(err instanceof InternalTransportError)) throw err;
        lastError = err;
        continue;
      }
      return this.read(operation, res.status, res.body);
    }
    throw new LedgerUnavailableError({ cause: lastError });
  }

  private read<O extends LedgerOperation>(
    operation: O,
    status: number,
    body: unknown,
  ): Result<O> {
    if (status === 400) {
      throw new RangeError(`billing refused ${operation}: ${messageOf(body)}`);
    }
    if (status >= 500)
      throw new LedgerUnavailableError({
        cause: new Error(`billing answered ${status}`),
      });
    if (status < 200 || status >= 300) {
      // 401/403/404: a misconfigured caller or a token that does not match its
      // user — a fault to fix, never a refusal the meter should act on.
      throw new Error(
        `billing answered ${status} to ${operation}: ${messageOf(body)}`,
      );
    }
    // Indexing the map by a generic key loses the per-operation pairing; the
    // result schema IS the one `Result<O>` is inferred from.
    const schema = LEDGER_OPERATIONS[operation].result as unknown as z.ZodType<
      Result<O>
    >;
    const parsed = schema.safeParse((body as { data?: unknown } | null)?.data);
    if (!parsed.success) {
      throw new LedgerUnavailableError({
        cause: new Error(`billing answered ${operation} outside its contract`),
      });
    }
    return parsed.data;
  }
}

function messageOf(body: unknown): string {
  const error = (body as { error?: { message?: unknown } } | null)?.error;
  return typeof error?.message === 'string' ? error.message : 'no message';
}
