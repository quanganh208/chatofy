/**
 * Free and Pro, one above the other: each its price, what it includes, and — on the
 * current one — "Your plan" with a stronger edge. Pro carries the upgrade buttons (by
 * card, by VietQR), or Manage subscription for Pro by card. The first upgrade is
 * Billing's one filled control, by the rules in `billing-offers.ts`.
 */

import { View } from 'react-native';
import type { CreditBalance, PaymentRail, Plan } from '@chatofy/types';
import { creditDate } from '@/billing/credit-amount';
import {
  formatUsd,
  formatVnd,
  offerAccessibilityLabel,
  upgradeOptions,
} from '@/billing/billing-offers';
import { Text } from '@/components/ui/text';
import { useLocale, useT } from '@/i18n/locale-provider';
import { cn } from '@/lib/utils';
import { GhostButton } from '@/ui/components/ghost-button';
import { PrimaryButton } from '@/ui/components/primary-button';

interface PlanComparisonProps {
  balance: CreditBalance;
  plans: Plan[];
  /** The checkout being opened, as `planCode:rail`; every buy button waits on it. */
  pending: string | null;
  onBuy: (plan: Plan, rail: PaymentRail) => void;
  onManage: () => void;
}

export function PlanComparison({ balance, plans, pending, onBuy, onManage }: PlanComparisonProps) {
  const t = useT();
  const { locale } = useLocale();
  const count = (n: number) => new Intl.NumberFormat(locale).format(n);
  const free = plans.find((plan) => plan.kind === 'free');
  const card = plans.find((plan) => plan.kind === 'subscription');
  const pass = plans.find((plan) => plan.kind === 'pass');
  const proCredits = (card ?? pass)?.credits;
  const isPro = balance.plan === 'pro';
  const closed = !balance.checkoutAllowed;
  const topups = t('web.billing.featureTopups');

  const proPrices = [
    ...(card?.priceUsdCents != null
      ? [t('web.billing.priceCard', { price: formatUsd(card.priceUsdCents, locale) })]
      : []),
    ...(pass?.priceVnd != null
      ? [t('web.billing.pricePass', { price: formatVnd(pass.priceVnd, locale) })]
      : []),
  ];
  const resets = balance.planResetsAt ? creditDate(balance.planResetsAt, locale) : null;
  const proStatus =
    isPro && balance.proSource === 'polar'
      ? resets
        ? t('web.billing.proRenewsOn', { date: resets })
        : t('common.billing.proSourcePolar')
      : isPro && balance.proSource === 'sepay' && resets
        ? t('common.billing.proSourceSepay', { date: resets })
        : undefined;

  return (
    <View className="gap-4">
      <PlanColumn
        name={t('common.billing.planFree')}
        current={!isPro}
        prices={
          free
            ? [
                t('web.billing.freePrice', {
                  price: locale === 'vi' ? formatVnd(0, locale) : formatUsd(0, locale),
                }),
              ]
            : []
        }
        features={[
          ...(free
            ? [t('web.billing.featureCreditsMonthly', { credits: count(free.credits) })]
            : []),
          t('web.billing.featureNoCarryOver'),
          topups,
        ]}
      />
      <PlanColumn
        name={t('common.billing.planPro')}
        current={isPro}
        prices={proPrices}
        status={proStatus}
        features={[
          ...(proCredits === undefined
            ? []
            : [t('web.billing.featureCreditsCycle', { credits: count(proCredits) })]),
          t('web.billing.featureCycleReset'),
          t('web.billing.featurePayOptions'),
          topups,
        ]}
      >
        {isPro && balance.proSource === 'polar' ? (
          <GhostButton label={t('web.account.manageSubscription')} onPress={onManage} />
        ) : null}
        {upgradeOptions(balance, plans).map((option) => {
          const key = `${option.plan.code}:${option.rail}`;
          const label = pending === key ? t('web.account.checkoutOpening') : t(option.label);
          const press = () => onBuy(option.plan, option.rail);
          const disabled = closed || pending !== null;
          // The column above shows the price; the button's spoken name carries it too,
          // and keeps naming the offer while its checkout opens.
          const accessibilityLabel = offerAccessibilityLabel(
            t(option.label),
            option.plan,
            option.rail,
            locale,
          );
          return option.primary ? (
            <PrimaryButton
              key={key}
              label={label}
              onPress={press}
              disabled={disabled}
              busy={pending === key}
              accessibilityLabel={accessibilityLabel}
            />
          ) : (
            <GhostButton
              key={key}
              label={label}
              onPress={press}
              disabled={disabled}
              accessibilityLabel={accessibilityLabel}
            />
          );
        })}
      </PlanColumn>
    </View>
  );
}

function PlanColumn({
  name,
  current,
  prices,
  features,
  status,
  children,
}: {
  name: string;
  current: boolean;
  prices: string[];
  features: string[];
  status?: string;
  children?: React.ReactNode;
}) {
  const t = useT();
  const [headline, ...others] = prices;
  return (
    <View
      className={cn(
        'gap-4 rounded-lg border p-4',
        current ? 'border-border-strong' : 'border-border',
      )}
    >
      <View className="gap-1">
        <View className="flex-row items-center justify-between gap-2">
          <Text className="text-lg font-semibold">{name}</Text>
          {current ? (
            <Text className="text-xs font-semibold uppercase text-muted-foreground">
              {t('web.billing.yourPlan')}
            </Text>
          ) : null}
        </View>
        {headline ? <Text className="text-md font-medium">{headline}</Text> : null}
        {others.map((price) => (
          <Text key={price} className="text-sm text-prose">
            {price}
          </Text>
        ))}
        {status ? <Text className="text-sm text-prose">{status}</Text> : null}
      </View>
      <View className="gap-2">
        {features.map((feature) => (
          <View key={feature} className="flex-row gap-2">
            <Text className="text-base text-muted-foreground">•</Text>
            <Text className="flex-1 text-base leading-6">{feature}</Text>
          </View>
        ))}
      </View>
      {children ? <View className="gap-2">{children}</View> : null}
    </View>
  );
}
