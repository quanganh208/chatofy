/**
 * What Billing offers this account, by web's rules (`use-credit-checkout.ts`,
 * `credit-plan-comparison.tsx`, `credit-topup-packs.tsx`), as pure functions so the
 * phone and web cannot drift on who may buy what:
 *
 * - a plan or pack is buyable on a rail when it lists the rail, the rail is not
 *   `unavailable`, and it has a price in that rail's currency;
 * - Free upgrades by card (Polar subscription) or by VietQR (SePay pass); Pro by
 *   VietQR may renew by VietQR, and Pro by card manages its subscription instead;
 * - the first upgrade is Billing's one filled control, and only while checkout is
 *   open and the account is on Free.
 */

import type { CreditBalance, PaymentRail, Plan } from '@chatofy/types';

export const RAILS = ['polar', 'sepay'] as const satisfies readonly PaymentRail[];

export function canBuyOn(plan: Plan, rail: PaymentRail, balance: CreditBalance): boolean {
  if (!plan.rails.includes(rail) || balance.rails[rail] === 'unavailable') return false;
  return (rail === 'polar' ? plan.priceUsdCents : plan.priceVnd) !== null;
}

export interface UpgradeOption {
  plan: Plan;
  rail: PaymentRail;
  label: 'web.billing.upgradeCard' | 'web.billing.upgradeQr' | 'web.billing.renewQr';
  /** Filled with the accent: the first upgrade, while checkout is open, on Free. */
  primary: boolean;
}

export function upgradeOptions(balance: CreditBalance, plans: readonly Plan[]): UpgradeOption[] {
  const card = plans.find((plan) => plan.kind === 'subscription');
  const pass = plans.find((plan) => plan.kind === 'pass');
  const isPro = balance.plan === 'pro';
  const options: Omit<UpgradeOption, 'primary'>[] = [];
  if (!isPro && card && canBuyOn(card, 'polar', balance)) {
    options.push({ plan: card, rail: 'polar', label: 'web.billing.upgradeCard' });
  }
  if (pass && canBuyOn(pass, 'sepay', balance) && (!isPro || balance.proSource === 'sepay')) {
    options.push({
      plan: pass,
      rail: 'sepay',
      label: isPro ? 'web.billing.renewQr' : 'web.billing.upgradeQr',
    });
  }
  const open = balance.checkoutAllowed;
  return options.map((option, index) => ({ ...option, primary: index === 0 && open && !isPro }));
}

/** Rails on which at least one top-up pack can be bought. */
export function topupRails(balance: CreditBalance, plans: readonly Plan[]): PaymentRail[] {
  return RAILS.filter((rail) =>
    plans.some((plan) => plan.kind === 'topup' && canBuyOn(plan, rail, balance)),
  );
}

/** The packs buyable on `rail`, smallest first. */
export function topupPacks(
  balance: CreditBalance,
  plans: readonly Plan[],
  rail: PaymentRail,
): Plan[] {
  return plans
    .filter((plan) => plan.kind === 'topup' && canBuyOn(plan, rail, balance))
    .sort((a, b) => a.credits - b.credits);
}

/** The rail a reader most likely pays with: VietQR in Vietnamese, card otherwise. */
export function preferredRail(locale: string): PaymentRail {
  return locale === 'vi' ? 'sepay' : 'polar';
}

export function formatUsd(cents: number, locale: string): string {
  return new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD' }).format(cents / 100);
}

export function formatVnd(dong: number, locale: string): string {
  return new Intl.NumberFormat(locale, { style: 'currency', currency: 'VND' }).format(dong);
}

/** A plan's price on a rail, in that rail's currency. */
export function priceOn(plan: Plan, rail: PaymentRail, locale: string): string {
  return rail === 'polar'
    ? formatUsd(plan.priceUsdCents ?? 0, locale)
    : formatVnd(plan.priceVnd ?? 0, locale);
}

/**
 * What an Upgrade or Renew button says to a screen reader: its visible words, then the
 * price, as web's `aria-labelledby` reads them. The visible words already name the
 * rail ("by card", "by VietQR"), so only the price is added.
 */
export function offerAccessibilityLabel(
  label: string,
  plan: Plan,
  rail: PaymentRail,
  locale: string,
): string {
  return `${label} ${priceOn(plan, rail, locale)}`;
}
