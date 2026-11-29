/**
 * A VietQR order, in the app: the code to scan with a banking app, the amount and the
 * transfer content (each copyable — the content is what matches the payment to the
 * order), and the order's status as it changes. The code sits on white in both
 * themes, so a camera reads it on a dark screen too.
 *
 * Open on the same phone as the banking app, the code can be saved by sharing its
 * image link; most banking apps also scan a code from the photo library.
 */

import { useState } from 'react';
import { Image, Pressable, Share, View } from 'react-native';
import { Copy } from 'lucide-react-native';
import type { CheckoutOrder, CheckoutResponse } from '@chatofy/types';
import { formatVnd } from '@/billing/billing-offers';
import { useCheckoutOrder } from '@/billing/use-checkout-order';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { useLocale, useT } from '@/i18n/locale-provider';
import { copyText } from '@/native/optional-native';
import { BottomSheet } from '@/ui/components/bottom-sheet';
import { scanGround } from '@/ui/elevation';
import { GhostButton } from '@/ui/components/ghost-button';
import { InlineNotice } from '@/ui/components/inline-notice';

export type SepayOrder = Extract<CheckoutResponse, { rail: 'sepay' }>;

const QR_SIZE = 240;

function statusKey(status: CheckoutOrder['status'] | undefined) {
  if (status === undefined || status === 'pending') return 'web.account.qrWaiting' as const;
  if (status === 'paid' || status === 'resolved_granted') return 'web.account.qrPaid' as const;
  if (status === 'expired' || status === 'resolved_dismissed')
    return 'web.account.qrExpired' as const;
  return 'web.account.qrNeedsReview' as const;
}

export function VietQrSheet({
  order,
  onPaid,
  onClose,
}: {
  order: SepayOrder | null;
  onPaid: () => void;
  onClose: () => void;
}) {
  const t = useT();
  const { locale } = useLocale();
  const [copied, setCopied] = useState(false);
  const status = useCheckoutOrder(order?.orderId ?? null, (settled) => {
    if (settled.status === 'paid' || settled.status === 'resolved_granted') onPaid();
  });
  if (!order) return null;
  const amount = formatVnd(order.amountVnd, locale);
  const paid = status?.status === 'paid' || status?.status === 'resolved_granted';

  const copy = (text: string) => {
    void copyText(text).then((ok) => setCopied(ok));
  };

  return (
    <BottomSheet
      visible
      title={t('web.account.qrTitle')}
      closeLabel={t('web.account.qrClose')}
      onClose={onClose}
    >
      <View className="items-center gap-4">
        <View style={scanGround} className="rounded-lg p-2">
          <Image
            source={{ uri: order.qrUrl }}
            style={{ width: QR_SIZE, height: QR_SIZE }}
            accessibilityLabel={t('web.account.qrImageAlt', { amount })}
            accessibilityIgnoresInvertColors
          />
        </View>
        <Text className="text-center text-sm text-prose">{t('web.account.qrCodeHint')}</Text>
      </View>

      <View className="rounded-lg border border-border">
        <CopyRow
          label={t('web.account.qrAmount')}
          value={amount}
          copyLabel={t('web.account.qrCopy')}
          onCopy={() => copy(String(order.amountVnd))}
        />
        <CopyRow
          label={t('web.account.qrCode')}
          value={order.orderCode}
          copyLabel={t('web.account.qrCopy')}
          onCopy={() => copy(order.orderCode)}
          last
        />
      </View>

      {copied ? <InlineNotice message={t('web.account.qrCopied')} /> : null}
      <InlineNotice
        tone={status?.status === 'needs_review' ? 'error' : 'info'}
        message={t(statusKey(status?.status))}
      />

      <View className="gap-2">
        {paid ? null : (
          <GhostButton
            label={t('mobile.billing.qrShare')}
            onPress={() =>
              void Share.share({ url: order.qrUrl, message: order.qrUrl }).catch(() => undefined)
            }
          />
        )}
        <GhostButton variant="link" label={t('web.account.qrClose')} onPress={onClose} />
      </View>
    </BottomSheet>
  );
}

function CopyRow({
  label,
  value,
  copyLabel,
  onCopy,
  last = false,
}: {
  label: string;
  value: string;
  copyLabel: string;
  onCopy: () => void;
  last?: boolean;
}) {
  return (
    <View
      className={
        last
          ? 'min-h-14 flex-row items-center gap-2 px-4'
          : 'min-h-14 flex-row items-center gap-2 border-b border-border px-4'
      }
    >
      <View className="flex-1 gap-1 py-2">
        <Text className="text-sm text-muted-foreground">{label}</Text>
        <Text className="text-md font-semibold" selectable>
          {value}
        </Text>
      </View>
      <Pressable
        onPress={onCopy}
        accessibilityRole="button"
        accessibilityLabel={`${copyLabel}: ${label}`}
        className="h-12 w-12 items-center justify-center rounded-full active:bg-muted"
      >
        <Icon as={Copy} size={18} className="text-foreground" />
      </Pressable>
    </View>
  );
}
