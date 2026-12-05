/**
 * The plan as a readout pill, as web's PlanBadge: an outline, never a fill — Free in
 * muted text, Pro in ink with a strong edge.
 */

import { View } from 'react-native';
import type { CreditBalance } from '@chatofy/types';
import { Text } from '@/components/ui/text';
import { useT } from '@/i18n/locale-provider';
import { cn } from '@/lib/utils';

export function PlanPill({ plan }: { plan: CreditBalance['plan'] }) {
  const t = useT();
  const pro = plan === 'pro';
  return (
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
  );
}
