import type { Prisma } from '../generated/prisma/client';

import type { CreditLedgerClientPort } from '../../../libs/credit-ledger-client/credit-ledger-client.port';

// Billing's full ledger port: what other services reach through
// `CreditLedgerClientPort`, plus `grant`, which only billing calls (the
// payment webhooks and the owner tools compose it with their own transaction).
// It is reached by the `CREDIT_LEDGER` injection token so the fast e2e suites —
// which boot the whole app on a stubbed Prisma — can swap in the in-memory
// ledger in `test/utils` without touching a database. Both implementations
// share `credit-spend.ts`, so they allocate and give back in the same order.
//
// Every amount here is integer credit-SECONDS (60 per credit).

export const CREDIT_LEDGER = Symbol('CREDIT_LEDGER');

// The shared shapes live with the client port; billing code keeps importing
// them from here.
export {
  LedgerUnavailableError,
  type CloseState,
  type DebitInput,
  type DebitResult,
  type LeaseState,
  type LedgerBalance,
  type NotOpen,
  type RefundInput,
  type RefundResult,
  type SettleInput,
  type SettleState,
} from '../../../libs/credit-ledger-client/credit-ledger-client.port';

export type GrantSource =
  'free' | 'subscription' | 'pass' | 'topup' | 'promo' | 'refund';

export interface GrantInput {
  userId: string;
  source: GrantSource;
  planCode?: string | null;
  /** Credit-seconds; must be positive. */
  amount: number;
  /** Start of the paid period this grant covers. */
  startsAt?: Date | null;
  /** Null never expires. */
  expiresAt?: Date | null;
  /** Minor units paid; 0 (the default) for anything free. */
  costBasis?: number;
  currency?: string | null;
  /** Idempotency key of what caused the grant; a second grant with it is a no-op. */
  externalRef: string;
  /** Written on the `grant` entry (an audit note, never shown to the user as-is). */
  reason?: string | null;
}

export type GrantResult =
  | { state: 'granted'; grantId: string }
  /** A grant with this `externalRef` already exists; nothing was written. */
  | { state: 'duplicate'; grantId: string };

/** The client port plus `grant`. Any operation may throw `LedgerUnavailableError`. */
export interface CreditLedgerPort extends CreditLedgerClientPort {
  /**
   * Writes a grant and its `grant` entry. With `tx`, runs inside the caller's
   * transaction (a webhook composes it with its dedup insert); a duplicate
   * `externalRef` is reported, never thrown, so it cannot abort that transaction.
   */
  grant(input: GrantInput, tx?: Prisma.TransactionClient): Promise<GrantResult>;
}
