/**
 * The balance, as web's Billing opens: everything spendable now as the large figure,
 * then where it comes from — the plan's credits and when they reset, top-up credits
 * that never expire — and the plan, with where Pro came from.
 */

import { View } from 'react-native';
import type { CreditBalance } from '@chatofy/types';
import { creditAmountMessage, creditDate } from '@/billing/credit-amount';
import { Text } from '@/components/ui/text';
import { useLocale, useT } from '@/i18n/locale-provider';
import { cn } from '@/lib/utils';

export function BalanceSummary({ balance }: { balance: CreditBalance }) {
  const t = useT();
  const { locale } = useLocale();
  const amount = (credits: number) => {
    const message = creditAmountMessage(credits, locale);
    return t(message.key, message.vars);
  };
  const pro = balance.plan === 'pro';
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
      <View className="rounded-lg border border-border">
        <Line
          label={t('common.billing.planCredits')}
          value={amount(balance.planCredits)}
          detail={resets ? t('common.billing.planResetsOn', { date: resets }) : undefined}
        />
        <Line
          label={t('common.billing.topupCredits')}
          value={amount(balance.topupCredits)}
          detail={t('common.billing.topupNeverExpire')}
        />
        <View className="min-h-14 flex-row items-center justify-between gap-4 px-4 py-2">
          <View className="flex-1 gap-1">
            <Text className="text-base">{t('common.billing.currentPlan')}</Text>
            {proSource ? <Text className="text-sm text-prose">{proSource}</Text> : null}
          </View>
          <View
            className={cn(
              'rounded-full border px-2 py-1',
              pro ? 'border-border-strong' : 'border-border',
            )}
          >
            <Text
              className={cn(
                'text-xs font-semibold',
                pro ? 'text-foreground' : 'text-muted-foreground',
              )}
            >
              {t(pro ? 'common.billing.planPro' : 'common.billing.planFree')}
            </Text>
          </View>
        </View>
      </View>
    </View>
  );
}

function Line({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <View className="min-h-14 flex-row items-center justify-between gap-4 border-b border-border px-4 py-2">
      <View className="flex-1 gap-1">
        <Text className="text-base">{label}</Text>
        {detail ? <Text className="text-sm text-prose">{detail}</Text> : null}
      </View>
      <Text className="text-base font-medium">{value}</Text>
    </View>
  );
}
