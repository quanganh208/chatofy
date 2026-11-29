import {
  creditBalanceSchema,
  creditsFromSeconds,
  creditUsageListReadSchema,
  type CreditBalance,
  type CreditUsageEntry,
  type CreditUsageKind,
  type ServerEvent,
} from '@chatofy/types';
import type { RealtimeErrorCause } from '@chatofy/realtime-client';
import type { MessageKey } from '@chatofy/i18n';
import { isUnauthorizedResponse, withUsableAccessToken } from './access-token';
import { intlLocale, t } from './i18n';

/**
 * The extension's read of the account's AI credits, and the words for the
 * credit codes a capture can be sent.
 *
 * Words from `@chatofy/i18n`, in the browser's language (`./i18n.ts`). Buying is
 * never offered here — it happens on the web.
 */

/** Usage rows the popup lists. The popup is 600px tall and already scrolls. */
export const POPUP_USAGE_ROWS = 5;

/** What one load produced, including why part of it is missing. */
export interface CreditsResult {
  balance: CreditBalance | null;
  usage: CreditUsageEntry[];
  /** Set on any failure. Whatever did load is still returned. */
  message?: string;
}

/** `signedOut` when there is no session left to read with, even after a renewal. */
type Read<T> = { ok: true; data: T } | { ok: false; message: string } | { ok: 'signedOut' };

/**
 * What to say when one of the two reads fails, by which read it was. A refused
 * read and an unreadable answer say the same thing: the status code is a system
 * word, and the next step is the same either way.
 */
const BALANCE_FAILED: MessageKey = 'extension.credits.loadFailed';
const USAGE_FAILED: MessageKey = 'extension.credits.usageLoadFailed';

/** One enveloped GET, parsed. Never throws. */
async function readEnveloped<T>(
  apiBaseUrl: string,
  url: string,
  parse: (data: unknown) => { success: true; data: T } | { success: false },
  failed: MessageKey,
): Promise<Read<T>> {
  let res: Response | null;
  try {
    res = await withUsableAccessToken(
      apiBaseUrl,
      (accessToken) => fetch(url, { headers: { authorization: `Bearer ${accessToken}` } }),
      isUnauthorizedResponse,
    );
  } catch {
    return {
      ok: false,
      message: t('extension.error.unreachable', { origin: new URL(url).origin }),
    };
  }
  if (res === null) return { ok: 'signedOut' };
  if (!res.ok) return { ok: false, message: t(failed) };
  const body = (await res.json().catch(() => null)) as { data?: unknown } | null;
  const parsed = parse(body?.data);
  return parsed.success ? { ok: true, data: parsed.data } : { ok: false, message: t(failed) };
}

/**
 * The balance and the newest usage rows, read together with one fresh token.
 *
 * Never throws: a network failure, an expired session or an unreadable answer
 * comes back as a message beside whatever half did load, so a usage page that
 * failed does not hide a balance that did not. Usage is read entry by entry, so
 * a usage kind a later API adds costs that row, not the list.
 */
export async function loadCredits(apiBaseUrl: string): Promise<CreditsResult> {
  // Both reads share one token, and one renewal when the API refuses it: the
  // renewal is single-flight per context (`access-token.ts`).
  const [balance, usage] = await Promise.all([
    readEnveloped(
      apiBaseUrl,
      `${apiBaseUrl}/billing/me`,
      (data) => creditBalanceSchema.safeParse(data),
      BALANCE_FAILED,
    ),
    readEnveloped(
      apiBaseUrl,
      `${apiBaseUrl}/billing/usage`,
      (data) => creditUsageListReadSchema.safeParse(data),
      USAGE_FAILED,
    ),
  ]);

  if (balance.ok === 'signedOut' || usage.ok === 'signedOut') {
    return { balance: null, usage: [], message: t('extension.credits.signInToSee') };
  }
  const result: CreditsResult = {
    balance: balance.ok ? balance.data : null,
    usage: usage.ok ? usage.data.entries.slice(0, POPUP_USAGE_ROWS) : [],
  };
  const message = !balance.ok ? balance.message : !usage.ok ? usage.message : undefined;
  return message === undefined ? result : { ...result, message };
}

// Built on use, not at load: the interface language can change while a page is open.
const numberFormat = () => new Intl.NumberFormat(intlLocale, { maximumFractionDigits: 2 });

/** "1 credit", "2.5 credits"; the sign is dropped, a caller that shows one adds it. */
export function formatCredits(credits: number): string {
  const magnitude = Math.abs(credits);
  return magnitude === 1
    ? t('common.billing.creditAmountOne')
    : t('common.billing.creditAmount', { credits: numberFormat().format(magnitude) });
}

/** A usage row's amount with its direction: "−1.5 credits", "+600 credits". */
export function formatSignedCredits(credits: number): string {
  const sign = credits > 0 ? '+' : credits < 0 ? '−' : '';
  return `${sign}${formatCredits(credits)}`;
}

export function usageKindLabel(kind: CreditUsageKind): string {
  return t(`common.billing.usageKind.${kind}`);
}

/**
 * What a capture's leg has seen of its turns, read when a credit code arrives.
 * The session hands every server event to `observe` BEFORE it reports a server
 * error, so a refusal knows whether a turn had opened. The balance the error
 * carried arrives on `onError`'s cause itself.
 */
export class CreditContext {
  /** Whether a turn opened; a credit refusal before one is a refused start. */
  turnOpened = false;

  observe(event: ServerEvent): void {
    if (event.type === 'server.session.ready') this.turnOpened = true;
  }

  reset(): void {
    this.turnOpened = false;
  }
}

/**
 * The words for the three credit codes, or null for any other code.
 *
 * `credits_exhausted` and `credits_unavailable` end the leg (the session stops
 * itself). `credits_low` is a notice: translation keeps going, and the sentence
 * says so, because the popup shows it where it shows failures.
 */
export function creditErrorMessage(
  cause: RealtimeErrorCause | undefined,
  context: { turnOpened: boolean },
): string | null {
  switch (cause?.code) {
    case 'credits_exhausted':
      return context.turnOpened
        ? t('extension.credits.exhausted')
        : t('common.billing.startRefused');
    case 'credits_unavailable':
      return t('common.billing.unavailable');
    case 'credits_low':
      return cause.remainingCreditSeconds === undefined
        ? t('common.billing.lowUnknown')
        : t('common.billing.low', {
            credits: formatCredits(creditsFromSeconds(cause.remainingCreditSeconds)),
          });
    default:
      return null;
  }
}
