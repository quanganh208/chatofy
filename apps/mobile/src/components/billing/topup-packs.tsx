/**
 * Top-up packs: choose how to pay (card or VietQR, VietQR first in Vietnamese), then a
 * pack — its credits, its price, and an outlined Buy. Packs never take the accent;
 * that belongs to the first upgrade above. Hidden when no rail can sell a pack.
 */

import { useState } from 'react';
import { View } from 'react-native';
import type { CreditBalance, PaymentRail, Plan } from '@chatofy/types';
import { creditAmountMessage } from '@/billing/credit-amount';
import { preferredRail, priceOn, RAILS, topupPacks, topupRails } from '@/billing/billing-offers';
import { Text } from '@/components/ui/text';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useLocale, useT } from '@/i18n/locale-provider';
import { selectionTick } from '@/native/optional-native';
import { GhostButton } from '@/ui/components/ghost-button';

const RAIL_LABEL = { polar: 'web.billing.methodCard', sepay: 'web.billing.methodQr' } as const;

interface TopupPacksProps {
  balance: CreditBalance;
  plans: Plan[];
  pending: string | null;
  onBuy: (plan: Plan, rail: PaymentRail) => void;
}

export function TopupPacks({ balance, plans, pending, onBuy }: TopupPacksProps) {
  const t = useT();
  const { locale } = useLocale();
  const [chosen, setChosen] = useState<PaymentRail>(() => preferredRail(locale));
  const usable = topupRails(balance, plans);
  if (usable.length === 0) return null;
  const rail = usable.includes(chosen) ? chosen : usable[0]!;
  const closed = !balance.checkoutAllowed;

  return (
    <View className="gap-4">
      <Text className="text-base text-prose">{t('web.pricing.topupsSummary')}</Text>
      <View className="gap-2">
        <Text className="text-sm font-medium">{t('web.billing.payWith')}</Text>
        <ToggleGroup
          type="single"
          value={rail}
          accessibilityLabel={t('web.billing.payWith')}
          onValueChange={(value) => {
            const next = RAILS.find((r) => r === value);
            if (next && usable.includes(next) && next !== rail) {
              selectionTick();
              setChosen(next);
            }
          }}
        >
          {RAILS.map((value) => (
            <ToggleGroupItem
              key={value}
              value={value}
              disabled={!usable.includes(value)}
              accessibilityLabel={t(RAIL_LABEL[value])}
            >
              <Text>{t(RAIL_LABEL[value])}</Text>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </View>

      <View className="rounded-lg border border-border">
        {topupPacks(balance, plans, rail).map((pack, index, all) => {
          const message = creditAmountMessage(pack.credits, locale);
          const credits = t(message.key, message.vars);
          const price = priceOn(pack, rail, locale);
          const key = `${pack.code}:${rail}`;
          return (
            <View
              key={key}
              className={
                index < all.length - 1
                  ? 'min-h-16 flex-row items-center gap-4 border-b border-border px-4 py-2'
                  : 'min-h-16 flex-row items-center gap-4 px-4 py-2'
              }
            >
              <View
                className="flex-1 gap-1"
                accessible
                accessibilityLabel={t(
                  rail === 'polar' ? 'web.account.buyTopupCard' : 'web.account.buyTopupQr',
                  { credits, price },
                )}
              >
                <Text className="text-md font-semibold">{credits}</Text>
                <Text className="text-sm text-prose">{price}</Text>
              </View>
              <View className="w-32">
                <GhostButton
                  label={pending === key ? t('web.account.checkoutOpening') : t('web.account.buy')}
                  disabled={closed || pending !== null}
                  onPress={() => onBuy(pack, rail)}
                />
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
}
