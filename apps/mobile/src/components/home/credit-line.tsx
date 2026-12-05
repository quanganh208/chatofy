/**
 * Home's account line: credits left and the plan, as web's sidebar footer shows them.
 * It opens the More tab, where Billing explains and tops up.
 *
 * A readout, never a filled control: the plan pill is an outline (Free in muted text,
 * Pro in ink with a strong edge). Under the number, web's hairline meter: the plan's
 * share of the balance in the dawn. While the balance loads, a placeholder holds the
 * line's height; after a failure with nothing to show it is gone — Billing is where a
 * failure is explained, as on web.
 */

import { Pressable, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight, Coins } from 'lucide-react-native';
import { getCreditBalance } from '@/clients/api-client';
import { creditQueryKeys } from '@/billing/use-credit-balance';
import { creditAmountMessage, creditShare } from '@/billing/credit-amount';
import { CreditShareBar } from '@/components/billing/credit-share-bar';
import { PlanPill } from '@/components/billing/plan-pill';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { useLocale, useT } from '@/i18n/locale-provider';

export function CreditLine({
  showPlan = true,
}: {
  /** Off where the plan is already beside the reader's name (More's identity row). */
  showPlan?: boolean;
}) {
  const t = useT();
  const { locale } = useLocale();
  const router = useRouter();
  const balance = useQuery({ queryKey: creditQueryKeys.balance, queryFn: getCreditBalance });
  if (!balance.data) {
    if (!balance.isPending) return null;
    return (
      <View className="min-h-12 justify-center rounded-lg border border-border px-4">
        <View className="h-3 w-20 rounded-full bg-muted" />
      </View>
    );
  }

  const { totalCredits, planCredits, plan } = balance.data;
  const amount = creditAmountMessage(totalCredits, locale);
  return (
    <Pressable
      onPress={() => router.push('/settings/billing' as Href)}
      accessibilityRole="button"
      className="min-h-12 flex-row items-center gap-2 rounded-lg border border-border px-4 active:bg-muted"
    >
      <Icon as={Coins} size={18} className="text-muted-foreground" />
      <View className="flex-1 gap-1 py-2">
        <Text className="text-sm">
          {t('web.chrome.creditsLeft', { amount: t(amount.key, amount.vars) })}
        </Text>
        <CreditShareBar planShare={creditShare(planCredits, totalCredits)} className="h-1" />
      </View>
      {showPlan ? <PlanPill plan={plan} /> : null}
      <Icon as={ChevronRight} size={18} className="text-muted-foreground" />
    </Pressable>
  );
}
