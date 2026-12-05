/**
 * A person with no picture: their initials on a neutral disc inside a dawn ring —
 * web's camera-off look on the pre-join preview and the call tile, so a person
 * looks the same before and after they join, on every device.
 *
 * The dawn is decoration only and never behind text (docs/design-guidelines.md,
 * Dawn): the initials sit on the `card` disc, and the ring is drawn by
 * react-native-svg because a gradient is not a colour a class can hold.
 */

import { useId } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Stop } from 'react-native-svg';
import { dawn } from '@chatofy/ui';
import { Text } from '@/components/ui/text';
import { initials } from '@/conference/initials';

/** The ring's width outside the disc, as web's `p-1`. */
const RING = 4;

export function DawnInitials({ name, size }: { name: string; size: 80 | 96 }) {
  const id = `dawn-${useId().replace(/[^\w-]/g, '')}`;
  const outer = size + RING * 2;
  const box = { width: outer, height: outer } as const;
  const disc = { width: size, height: size, top: RING, left: RING } as const;
  return (
    <View style={box} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={outer} height={outer}>
        <Defs>
          {/* 135deg, as web's linear-gradient. */}
          <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={dawn.peach} />
            <Stop offset="0.5" stopColor={dawn.lavender} />
            <Stop offset="1" stopColor={dawn.mint} />
          </LinearGradient>
        </Defs>
        <Circle cx={outer / 2} cy={outer / 2} r={outer / 2} fill={`url(#${id})`} />
      </Svg>
      <View style={disc} className="absolute items-center justify-center rounded-full bg-card">
        <Text className={size === 96 ? 'text-xl font-semibold' : 'text-lg font-semibold'}>
          {initials(name) || '?'}
        </Text>
      </View>
    </View>
  );
}
