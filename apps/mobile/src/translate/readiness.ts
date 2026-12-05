/**
 * What would stop a conversation starting, said before anyone presses Start: web's
 * readiness banner (`readiness-banner.tsx`), rule for rule.
 *
 * It reports problems and nothing else — silence means ready. Only definite answers
 * speak: a refused permission, no input device once permission was granted (an empty
 * list before that is the absence of an answer), a balance under one credit or at two
 * or fewer. An unread balance, a permission not yet asked and a probe still in flight
 * say nothing; pressing Start reports any real fault.
 */

import type { MessageKey } from '@chatofy/i18n';
import type { CreditBalance } from '@chatofy/types';
import { creditAmountMessage, type CreditMessage } from '../billing/credit-amount.ts';

/** The phone's answer about the microphone, as the recorder reports it. */
export type MicPermission = 'Granted' | 'Denied' | 'Undetermined' | 'unknown';

/**
 * The microphone fault to report, or null. `inputs` is how many input devices the
 * phone lists, or null when it could not say. A refusal wins over an absence: it is
 * the more certain and the more actionable, and may be why the list is empty.
 */
export function microphoneFault(
  permission: MicPermission,
  inputs: number | null,
): MessageKey | null {
  if (permission === 'Denied') return 'mobile.translate.micDenied';
  if (permission === 'Granted' && inputs === 0) return 'web.translate.micNotFound';
  return null;
}

/** At or under this many credits, a conversation started now will stop soon. */
const LOW_CREDITS = 2;

export type CreditsFault =
  { key: 'common.billing.startRefused' } | { key: 'common.billing.low'; amount: CreditMessage };

/** The balance, when it is a definite problem; an unread one says nothing. */
export function creditsFault(
  balance: Pick<CreditBalance, 'totalCredits'> | null | undefined,
  locale: string,
): CreditsFault | null {
  if (!balance) return null;
  if (balance.totalCredits < 1) return { key: 'common.billing.startRefused' };
  if (balance.totalCredits <= LOW_CREDITS) {
    return { key: 'common.billing.low', amount: creditAmountMessage(balance.totalCredits, locale) };
  }
  return null;
}
