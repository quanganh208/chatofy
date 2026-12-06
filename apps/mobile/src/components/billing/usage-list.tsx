/**
 * What the credits were spent on, newest first, under each day: the kind with its
 * icon, the time, and the signed amount — a real minus for a spend, a plus in the
 * `speaking` colour for credits added, as web draws them. A row with a conversation
 * opens it. More loads on request, a page at a time.
 */

import { ActivityIndicator, Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useInfiniteQuery } from '@tanstack/react-query';
import {
  Ban,
  ChevronRight,
  Gift,
  Hourglass,
  Languages,
  Undo2,
  Video,
  type LucideIcon,
} from 'lucide-react-native';
import type { MessageKey, Translate } from '@chatofy/i18n';
import type { CreditUsageEntry, CreditUsageKind } from '@chatofy/types';
import { creditAmountMessage, creditDate, creditSign, usageDayWord } from '@/billing/credit-amount';
import { creditQueryKeys } from '@/billing/use-credit-balance';
import { listCreditUsage } from '@/clients/api-client';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { groupByDayOf } from '@/history/day-groups';
import { useLocale, useT } from '@/i18n/locale-provider';
import { cn } from '@/lib/utils';
import { GhostButton } from '@/ui/components/ghost-button';
import { InlineNotice } from '@/ui/components/inline-notice';

const KIND: Record<CreditUsageKind, { label: MessageKey; icon: LucideIcon }> = {
  translate: { label: 'common.billing.usageKind.translate', icon: Languages },
  minutes: { label: 'common.billing.usageKind.minutes', icon: Video },
  grant: { label: 'common.billing.usageKind.grant', icon: Gift },
  refund: { label: 'common.billing.usageKind.refund', icon: Undo2 },
  expire: { label: 'common.billing.usageKind.expire', icon: Hourglass },
  void: { label: 'common.billing.usageKind.void', icon: Ban },
};

/** Web's usage day heading: "Today", "Yesterday", else the date as Billing writes it. */
function dayHeading(at: string, locale: string, t: Translate): string {
  const word = usageDayWord(at);
  if (word === 'today') return t('web.billing.usageToday');
  if (word === 'yesterday') return t('web.billing.usageYesterday');
  return creditDate(at, locale);
}

export function UsageList() {
  const t = useT();
  const { locale } = useLocale();
  const query = useInfiniteQuery({
    queryKey: creditQueryKeys.usage,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => listCreditUsage(pageParam),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });

  if (query.isPending) return <ActivityIndicator className="text-muted-foreground" />;
  // A failed next page keeps what was read; only a first read that failed replaces it.
  if (query.isError && !query.data) {
    return (
      <View className="gap-2">
        <InlineNotice tone="error" message={t('common.billing.usageLoadFailed')} />
        <GhostButton label={t('web.history.retry')} onPress={() => void query.refetch()} />
      </View>
    );
  }
  const entries = query.data.pages.flatMap((page) => page.entries);
  if (entries.length === 0) {
    return <Text className="text-base text-prose">{t('common.billing.usageEmpty')}</Text>;
  }

  return (
    <View className="gap-4">
      {groupByDayOf(
        entries,
        (entry) => entry.at,
        (then) => dayHeading(then.toISOString(), locale, t),
      ).map((day) => (
        <View key={day.key} className="gap-1">
          <Text className="text-xs font-semibold uppercase text-muted-foreground">{day.label}</Text>
          {day.items.map((entry, index) => (
            <UsageRow key={entry.id} entry={entry} last={index === day.items.length - 1} />
          ))}
        </View>
      ))}
      {query.hasNextPage ? (
        <GhostButton
          label={t('web.account.usageShowMore')}
          disabled={query.isFetchingNextPage}
          onPress={() => void query.fetchNextPage()}
        />
      ) : null}
      {query.isFetchNextPageError ? (
        <InlineNotice tone="error" message={t('common.billing.usageLoadFailed')} />
      ) : null}
    </View>
  );
}

function UsageRow({ entry, last }: { entry: CreditUsageEntry; last: boolean }) {
  const t = useT();
  const { locale } = useLocale();
  const router = useRouter();
  const { label, icon } = KIND[entry.kind];
  const message = creditAmountMessage(entry.credits, locale);
  const amount = `${creditSign(entry.credits)}${t(message.key, message.vars)}`;
  const time = new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' }).format(
    new Date(entry.at),
  );
  const conversationId = entry.conversationId;
  const body = (
    <>
      <Icon as={icon} size={18} className="text-muted-foreground" />
      <View className="flex-1 gap-1">
        <Text className="text-base">{t(label)}</Text>
        <Text className="text-sm text-prose">
          {entry.kind === 'grant' && entry.label ? `${time} · ${entry.label}` : time}
        </Text>
      </View>
      <Text className={cn('text-base font-medium', entry.credits > 0 && 'text-speaking')}>
        {amount}
      </Text>
      {conversationId ? (
        <Icon as={ChevronRight} size={18} className="text-muted-foreground" />
      ) : null}
    </>
  );
  const row = cn('min-h-14 flex-row items-center gap-4 py-2', !last && 'border-b border-border');
  if (!conversationId) return <View className={row}>{body}</View>;
  return (
    <Pressable
      onPress={() =>
        router.push({ pathname: '/history/[conversationId]', params: { conversationId } })
      }
      accessibilityRole="link"
      accessibilityHint={t('common.billing.usageOpenConversation')}
      className={cn(row, 'active:bg-muted')}
    >
      {body}
    </Pressable>
  );
}
