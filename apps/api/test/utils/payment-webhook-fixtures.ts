// Provider payloads for the payment webhook suites, shaped like the real
// deliveries. Signing is separate (payment-webhook-signing.ts); the routes and
// the env they are checked against belong to each suite.

/** SePay transaction ids, unique per run so a suite's rows never collide with another's. */
let txSeq = Math.floor(Math.random() * 1e6) * 1000;

/** An `order.paid` as Polar's 2026-04 `Order`, embedded subscription included. */
export function orderPaid(o: {
  id: string;
  userId: string;
  reason: 'purchase' | 'subscription_create' | 'subscription_cycle';
  productId?: string;
  period?: [Date, Date];
  externalId?: string | null;
  /** Replaces the checkout metadata; null sends none, as a renewal may. */
  metadata?: Record<string, unknown> | null;
}) {
  return {
    type: 'order.paid',
    timestamp: new Date().toISOString(),
    data: {
      id: o.id,
      created_at: new Date().toISOString(),
      modified_at: new Date().toISOString(),
      status: 'paid',
      paid: true,
      billing_reason: o.reason,
      subtotal_amount: o.reason === 'purchase' ? 500 : 999,
      net_amount: o.reason === 'purchase' ? 500 : 999,
      tax_amount: 0,
      total_amount: o.reason === 'purchase' ? 500 : 999,
      currency: 'usd',
      customer_id: `cus_${o.userId}`,
      customer: {
        id: `cus_${o.userId}`,
        external_id: o.externalId === undefined ? o.userId : o.externalId,
      },
      product_id:
        o.productId ?? (o.reason === 'purchase' ? 'prod_t250' : 'prod_pro'),
      subscription_id: o.period ? `sub_${o.userId}` : null,
      subscription: o.period
        ? {
            id: `sub_${o.userId}`,
            status: 'active',
            current_period_start: o.period[0].toISOString(),
            current_period_end: o.period[1].toISOString(),
            cancel_at_period_end: false,
          }
        : null,
      metadata:
        o.metadata !== undefined
          ? o.metadata
          : {
              userId: o.userId,
              planCode: o.reason === 'purchase' ? 'topup_250' : 'pro_monthly',
            },
      items: [],
    },
  };
}

/** A SePay incoming transfer to the account the suites configure (`0123456789` at MBBank). */
export function transfer(
  code: string | null,
  amount: number,
  content?: string,
) {
  return {
    id: ++txSeq,
    gateway: 'MBBank',
    transactionDate: '2026-11-09 19:00:00',
    accountNumber: '0123456789',
    subAccount: '',
    code,
    content: content ?? `${code ?? 'no code'} chuyen tien`,
    transferType: 'in',
    description: '',
    transferAmount: amount,
    accumulated: 0,
    referenceCode: `FT${txSeq}`,
  };
}
