/**
 * Watches one VietQR order while its code is on screen, as web's `useCheckoutOrder`
 * does: every 3s until the order settles; once it expires, every 15s for a while
 * longer, because a bank transfer can land after the code's window and still be
 * granted. A failed poll is transient — the next tick asks again.
 */

import { useEffect, useRef, useState } from 'react';
import type { CheckoutOrder, CheckoutOrderStatus } from '@chatofy/types';
import { getCheckoutOrder } from '@/clients/api-client';

export const ORDER_POLL_MS = 3000;
const EXPIRED_ORDER_POLL_MS = 15_000;
const EXPIRED_ORDER_POLLS = 40;

const SETTLED: ReadonlySet<CheckoutOrderStatus> = new Set([
  'paid',
  'needs_review',
  'resolved_granted',
  'resolved_dismissed',
]);

export function useCheckoutOrder(
  orderId: string | null,
  onSettled?: (order: CheckoutOrder) => void,
): CheckoutOrder | null {
  const [answer, setAnswer] = useState<{ orderId: string; order: CheckoutOrder } | null>(null);
  const settledRef = useRef(onSettled);
  useEffect(() => {
    settledRef.current = onSettled;
  });

  useEffect(() => {
    if (!orderId) return;
    let stopped = false;
    let expired = false;
    let expiredPolls = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const tick = () => {
      if (expired) expiredPolls += 1;
      getCheckoutOrder(orderId)
        .then((next) => {
          if (stopped) return;
          setAnswer({ orderId, order: next });
          if (SETTLED.has(next.status)) {
            stopped = true;
            settledRef.current?.(next);
          } else if (next.status === 'expired') {
            expired = true;
          }
        })
        .catch(() => undefined)
        .finally(() => {
          if (expired && expiredPolls >= EXPIRED_ORDER_POLLS) stopped = true;
          if (!stopped) timer = setTimeout(tick, expired ? EXPIRED_ORDER_POLL_MS : ORDER_POLL_MS);
        });
    };
    timer = setTimeout(tick, ORDER_POLL_MS);
    return () => {
      stopped = true;
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [orderId]);

  return answer !== null && answer.orderId === orderId ? answer.order : null;
}
