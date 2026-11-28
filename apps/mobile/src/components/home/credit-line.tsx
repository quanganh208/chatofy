/**
 * Home's account line: credits left and the plan, as web's sidebar footer shows them.
 * It opens the More tab, where Billing explains and tops up.
 *
 * A readout, never a filled control: the plan pill is an outline (Free in muted text,
 * Pro in ink with a strong edge). Nothing is drawn while the balance loads or after it
 * fails — Billing is where a failure is explained, as on web.
 */

import { Pressable, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight, Coins } from 'lucide-react-native';
import { getCreditBalance } from '@/clients/api-client';
import { creditQueryKeys } from '@/billing/use-credit-balance';
import { creditAmountMessage } from '@/billing/credit-amount';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { useLocale, useT } from '@/i18n/locale-provider';
import { cn } from '@/lib/utils';

export function CreditLine() {
  const t = useT();
  const { locale } = useLocale();
  const router = useRouter();
  const balance = useQuery({ queryKey: creditQueryKeys.balance, queryFn: getCreditBalance });
  if (!balance.data) return null;

  const { totalCredits, plan } = balance.data;
  const amount = creditAmountMessage(totalCredits, locale);
  const pro = plan === 'pro';
  return (
    <Pressable
      onPress={() => router.push('/settings/billing' as Href)}
      accessibilityRole="button"
      className="min-h-12 flex-row items-center gap-2 rounded-lg border border-border px-4 active:bg-muted"
    >
      <Icon as={Coins} size={18} className="text-muted-foreground" />
      <Text className="flex-1 text-sm">
        {t('web.chrome.creditsLeft', { amount: t(amount.key, amount.vars) })}
      </Text>
      <View
        className={cn(
          'rounded-full border px-2 py-1',
          pro ? 'border-border-strong' : 'border-border',
        )}
      >
        <Text
          className={cn('text-xs font-semibold', pro ? 'text-foreground' : 'text-muted-foreground')}
        >
          {t(pro ? 'common.billing.planPro' : 'common.billing.planFree')}
        </Text>
      </View>
      <Icon as={ChevronRight} size={18} className="text-muted-foreground" />
    </Pressable>
  );
}
