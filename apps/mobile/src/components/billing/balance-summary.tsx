/**
 * The balance, as web's Billing opens: everything spendable now as the large figure,
 * the split as a bar (plan credits in the dawn, top-ups in grey), then where it comes
 * from — the plan's credits and when they reset, top-up credits that never expire,
 * each led by its bar colour — and the plan, with where Pro came from.
 */

import { View } from 'react-native';
import type { CreditBalance } from '@chatofy/types';
import type { ReactNode } from 'react';
import { creditAmountMessage, creditDate, creditShare } from '@/billing/credit-amount';
import { CreditShareBar, DawnFill } from '@/components/billing/credit-share-bar';
import { PlanPill } from '@/components/billing/plan-pill';
import { Text } from '@/components/ui/text';
import { useLocale, useT } from '@/i18n/locale-provider';

export function BalanceSummary({ balance }: { balance: CreditBalance }) {
  const t = useT();
  const { locale } = useLocale();
  const amount = (credits: number) => {
    const message = creditAmountMessage(credits, locale);
    return t(message.key, message.vars);
  };
  const resets = balance.planResetsAt ? creditDate(balance.planResetsAt, locale) : null;
  const proSource =
    balance.proSource === 'polar'
      ? t('common.billing.proSourcePolar')
      : balance.proSource === 'sepay' && resets
        ? t('common.billing.proSourceSepay', { date: resets })
        : null;

  return (
    <View className="gap-4">
      <View className="gap-1">
        <Text className="text-sm text-muted-foreground">{t('common.billing.totalCredits')}</Text>
        <Text className="text-xl font-semibold">{amount(balance.totalCredits)}</Text>
      </View>
      <CreditShareBar
        planShare={creditShare(balance.planCredits, balance.totalCredits)}
        topupShare={creditShare(balance.topupCredits, balance.totalCredits)}
        className="h-1.5"
      />
      <View className="rounded-lg border border-border">
        <Line
          swatch={
            <View className="size-2 overflow-hidden rounded-full">
              <DawnFill />
            </View>
          }
          label={t('common.billing.planCredits')}
          value={amount(balance.planCredits)}
          detail={resets ? t('common.billing.planResetsOn', { date: resets }) : undefined}
        />
        <Line
          swatch={<View className="size-2 rounded-full bg-border-control" />}
          label={t('common.billing.topupCredits')}
          value={amount(balance.topupCredits)}
          detail={t('common.billing.topupNeverExpire')}
        />
        <View className="min-h-14 flex-row items-center justify-between gap-4 px-4 py-2">
          <View className="flex-1 gap-1">
            <Text className="text-base">{t('common.billing.currentPlan')}</Text>
            {proSource ? <Text className="text-sm text-prose">{proSource}</Text> : null}
          </View>
          <PlanPill plan={balance.plan} />
        </View>
      </View>
    </View>
  );
}

function Line({
  swatch,
  label,
  value,
  detail,
}: {
  /** The bar segment's colour, so the row reads as the bar's legend. */
  swatch: ReactNode;
  label: string;
  value: string;
  detail?: string;
}) {
  return (
    <View className="min-h-14 flex-row items-center justify-between gap-4 border-b border-border px-4 py-2">
      <View className="flex-1 gap-1">
        <View className="flex-row items-center gap-2">
          {swatch}
          <Text className="text-base">{label}</Text>
        </View>
        {detail ? <Text className="text-sm text-prose">{detail}</Text> : null}
      </View>
      <Text className="text-base font-medium">{value}</Text>
    </View>
  );
}
