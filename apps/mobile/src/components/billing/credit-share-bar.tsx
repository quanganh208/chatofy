/**
 * The balance split as a bar, as web draws it on the credit line and in Billing: this
 * period's plan credits in the dawn gradient, top-ups (when shown) in a solid grey,
 * the rest the muted track. Decorative — the text beside it says the numbers, so a
 * screen reader hears them once.
 *
 * The dawn is drawn with react-native-svg, which the brand mark already uses: a
 * NativeWind class cannot hold a gradient.
 */

import { useId } from 'react';
import { View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { dawn } from '@chatofy/ui';
import { cn } from '@/lib/utils';

/** The dawn gradient, filling whatever box it is put in. */
export function DawnFill() {
  const id = `dawn-${useId().replace(/[^\w-]/g, '')}`;
  return (
    <Svg width="100%" height="100%" preserveAspectRatio="none">
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor={dawn.peach} />
          <Stop offset="0.5" stopColor={dawn.lavender} />
          <Stop offset="1" stopColor={dawn.mint} />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${id})`} />
    </Svg>
  );
}

export function CreditShareBar({
  planShare,
  topupShare,
  className,
}: {
  /** Whole-number percentages of the total (see `creditShare`). */
  planShare: number;
  topupShare?: number;
  /** The bar's height and spacing, e.g. `h-1` on the credit line. */
  className?: string;
}) {
  return (
    <View
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className={cn('w-full flex-row overflow-hidden rounded-full bg-muted', className)}
    >
      {planShare > 0 ? (
        <View className="h-full" style={{ width: `${planShare}%` }}>
          <DawnFill />
        </View>
      ) : null}
      {topupShare && topupShare > 0 ? (
        <View className="h-full bg-border-control" style={{ width: `${topupShare}%` }} />
      ) : null}
    </View>
  );
}
