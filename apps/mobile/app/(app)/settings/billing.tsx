/**
 * Billing, bought on the phone: the balance, Free beside Pro with the upgrades,
 * top-up packs, and what the credits were spent on. Web's Billing tab, by its rules.
 *
 * Paying by card opens Polar's checkout in an in-app browser; closing it re-reads the
 * balance. Paying by VietQR shows the code here and watches the order until the bank
 * transfer lands. While purchases are closed (or a rail is in test mode) a line says
 * so, and the buy buttons are disabled rather than dead.
 */

import { useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import * as WebBrowser from 'expo-web-browser';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiClientError } from '@chatofy/api-client';
import type { CreditBalance, PaymentRail, Plan } from '@chatofy/types';
import { RAILS } from '@/billing/billing-offers';
import { creditQueryKeys } from '@/billing/use-credit-balance';
import {
  createCheckout,
  getBillingPortal,
  getCreditBalance,
  listPlans,
} from '@/clients/api-client';
import { BalanceSummary } from '@/components/billing/balance-summary';
import { PlanComparison } from '@/components/billing/plan-comparison';
import { TopupPacks } from '@/components/billing/topup-packs';
import { UsageList } from '@/components/billing/usage-list';
import { VietQrSheet, type SepayOrder } from '@/components/billing/vietqr-sheet';
import { Text } from '@/components/ui/text';
import { useT } from '@/i18n/locale-provider';
import { GhostButton } from '@/ui/components/ghost-button';
import { InlineNotice } from '@/ui/components/inline-notice';

export default function BillingScreen() {
  const t = useT();
  const queryClient = useQueryClient();
  const balanceQuery = useQuery({ queryKey: creditQueryKeys.balance, queryFn: getCreditBalance });
  const plansQuery = useQuery({ queryKey: creditQueryKeys.plans, queryFn: listPlans });
  const [pending, setPending] = useState<string | null>(null);
  const [refused, setRefused] = useState(false);
  const [failed, setFailed] = useState(false);
  const [order, setOrder] = useState<SepayOrder | null>(null);

  const refresh = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: creditQueryKeys.balance });
    void queryClient.invalidateQueries({ queryKey: creditQueryKeys.usage });
  }, [queryClient]);
  // Back from another tab, the figures may have moved.
  useFocusEffect(refresh);

  const buy = async (plan: Plan, rail: PaymentRail) => {
    setPending(`${plan.code}:${rail}`);
    setRefused(false);
    setFailed(false);
    try {
      const answer = await createCheckout({ planCode: plan.code, rail });
      if (answer.rail === 'polar') {
        await WebBrowser.openBrowserAsync(answer.url);
        refresh();
      } else {
        setOrder(answer);
      }
    } catch (err) {
      if (err instanceof ApiClientError && err.error.code === 'CHECKOUT_NOT_OPEN') setRefused(true);
      else setFailed(true);
    } finally {
      setPending(null);
    }
  };

  const manage = async () => {
    setFailed(false);
    try {
      const { url } = await getBillingPortal();
      await WebBrowser.openBrowserAsync(url);
      refresh();
    } catch {
      setFailed(true);
    }
  };

  const balance = balanceQuery.data;
  const plans = plansQuery.data?.plans;

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      className="flex-1 bg-background"
      contentContainerClassName="gap-8 px-4 pb-8 pt-4"
      refreshControl={
        <RefreshControl
          refreshing={balanceQuery.isRefetching}
          onRefresh={() => {
            refresh();
            void plansQuery.refetch();
          }}
        />
      }
    >
      <Section title={t('common.billing.title')}>
        {balance ? (
          <BalanceSummary balance={balance} />
        ) : balanceQuery.isError ? (
          <View className="gap-2">
            <InlineNotice tone="error" message={t('common.billing.loadFailed')} />
            <GhostButton
              label={t('web.history.retry')}
              onPress={() => void balanceQuery.refetch()}
            />
          </View>
        ) : (
          <ActivityIndicator className="text-muted-foreground" />
        )}
      </Section>

      {balance ? (
        <Section title={t('web.billing.planTitle')}>
          <CheckoutNotice balance={balance} refused={refused} />
          {failed ? <InlineNotice tone="error" message={t('web.account.checkoutFailed')} /> : null}
          {plans ? (
            plans.length > 0 ? (
              <PlanComparison
                balance={balance}
                plans={plans}
                pending={pending}
                onBuy={(plan, rail) => void buy(plan, rail)}
                onManage={() => void manage()}
              />
            ) : (
              <Text className="text-base text-prose">{t('web.pricing.pricesUnavailable')}</Text>
            )
          ) : plansQuery.isError ? (
            <Text className="text-base text-prose">{t('web.pricing.pricesUnavailable')}</Text>
          ) : (
            <ActivityIndicator className="text-muted-foreground" />
          )}
        </Section>
      ) : null}

      {balance && plans ? (
        <Section title={t('web.account.buyTitle')}>
          <TopupPacks
            balance={balance}
            plans={plans}
            pending={pending}
            onBuy={(plan, rail) => void buy(plan, rail)}
          />
        </Section>
      ) : null}

      <Section title={t('common.billing.usageTitle')}>
        <UsageList />
      </Section>

      <VietQrSheet order={order} onPaid={refresh} onClose={() => setOrder(null)} />
    </ScrollView>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View className="gap-4">
      <Text accessibilityRole="header" className="text-lg font-semibold">
        {title}
      </Text>
      {children}
    </View>
  );
}

/** Why buying is off, or that a rail takes test payments only. */
function CheckoutNotice({ balance, refused }: { balance: CreditBalance; refused: boolean }) {
  const t = useT();
  if (!balance.checkoutAllowed || refused) {
    return <InlineNotice message={t('common.billing.checkoutClosed')} />;
  }
  const sandbox = RAILS.filter((rail) => balance.rails[rail] === 'sandbox');
  if (sandbox.length === 0) return null;
  return (
    <InlineNotice
      message={
        sandbox.length === 2
          ? t('web.billing.railSandboxBoth')
          : t(sandbox[0] === 'polar' ? 'web.account.railSandboxCard' : 'web.account.railSandboxQr')
      }
    />
  );
}
