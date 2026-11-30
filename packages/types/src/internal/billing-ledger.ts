// POST /internal/billing/ledger/<operation> — the credit ledger as other
// services reach it. Amounts are integer credit-SECONDS, as in the ledger.
// `open-lease` and `extend-lease` carry an idempotency key the caller mints
// once per logical call and reuses on its retries, so a retry after a lost
// response yields one lease and one extension, not two.
import { z } from 'zod';

const seconds = z.number().int();
const idempotencyKey = z.string().min(8).max(200);

export const ledgerBalanceRequestSchema = z.object({ userId: z.string().min(1) });
export const ledgerBalanceSchema = z.object({
  available: seconds,
  held: seconds,
  planSeconds: seconds,
  topupSeconds: seconds,
  planResetsAt: z.string().datetime({ offset: true }).nullable(),
  plan: z.enum(['free', 'pro']),
  proSource: z.enum(['subscription', 'pass']).nullable(),
});

export const ledgerDebitRequestSchema = z.object({
  userId: z.string().min(1),
  amount: seconds.positive(),
  idempotencyKey,
  reason: z.string().nullable().optional(),
  sessionId: z.string().nullable().optional(),
  conversationId: z.string().nullable().optional(),
});
export const ledgerDebitResultSchema = z.discriminatedUnion('state', [
  z.object({ state: z.literal('ok'), duplicate: z.boolean(), available: seconds }),
  z.object({ state: z.literal('insufficient'), available: seconds }),
]);

export const ledgerRefundRequestSchema = z.object({
  userId: z.string().min(1),
  debitKey: idempotencyKey,
  idempotencyKey,
  reason: z.string().nullable().optional(),
});
export const ledgerRefundResultSchema = z.object({
  state: z.literal('ok'),
  refunded: seconds,
  duplicate: z.boolean(),
});

const notOpenSchema = z.object({ state: z.literal('not_open') });
const leaseStateSchema = z.object({
  state: z.literal('ok'),
  leaseId: z.string(),
  held: seconds,
  consumed: seconds,
  granted: seconds,
  available: seconds,
});

export const ledgerOpenLeaseRequestSchema = z.object({
  userId: z.string().min(1),
  want: seconds.nonnegative(),
  idempotencyKey,
});
export const ledgerOpenLeaseResultSchema = leaseStateSchema;

export const ledgerExtendLeaseRequestSchema = z.object({
  leaseId: z.string().min(1),
  want: seconds.nonnegative(),
  idempotencyKey,
});
export const ledgerExtendLeaseResultSchema = z.discriminatedUnion('state', [
  leaseStateSchema,
  notOpenSchema,
]);

export const ledgerSettleLeaseRequestSchema = z.object({
  leaseId: z.string().min(1),
  seconds: seconds.nonnegative(),
  sessionId: z.string().min(1),
  conversationId: z.string().nullable().optional(),
  idempotencyKey: idempotencyKey.optional(),
});
export const ledgerSettleLeaseResultSchema = z.discriminatedUnion('state', [
  z.object({
    state: z.literal('ok'),
    covered: seconds,
    uncovered: seconds,
    duplicate: z.boolean(),
    available: seconds,
  }),
  notOpenSchema,
]);

export const ledgerCloseLeaseRequestSchema = z.object({ leaseId: z.string().min(1) });
export const ledgerCloseLeaseResultSchema = z.discriminatedUnion('state', [
  z.object({ state: z.literal('ok'), released: seconds }),
  notOpenSchema,
]);

/** Every ledger operation by its path segment, with the request and result it takes. */
export const LEDGER_OPERATIONS = {
  balance: { request: ledgerBalanceRequestSchema, result: ledgerBalanceSchema },
  debit: { request: ledgerDebitRequestSchema, result: ledgerDebitResultSchema },
  refund: { request: ledgerRefundRequestSchema, result: ledgerRefundResultSchema },
  'open-lease': { request: ledgerOpenLeaseRequestSchema, result: ledgerOpenLeaseResultSchema },
  'extend-lease': {
    request: ledgerExtendLeaseRequestSchema,
    result: ledgerExtendLeaseResultSchema,
  },
  'settle-lease': {
    request: ledgerSettleLeaseRequestSchema,
    result: ledgerSettleLeaseResultSchema,
  },
  'close-lease': { request: ledgerCloseLeaseRequestSchema, result: ledgerCloseLeaseResultSchema },
} as const;
export type LedgerOperation = keyof typeof LEDGER_OPERATIONS;
