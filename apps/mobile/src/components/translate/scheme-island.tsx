/**
 * A region drawn in a given scheme whatever the page's: the theme's variables declared
 * again on this view, so every token class under it (`text-prose`,
 * `text-muted-foreground`, `border-border`) resolves in that scheme. What a reading
 * ground that forces its own scheme needs — a black ground on a light page must carry
 * the dark theme's ink, the meta lines included, not only the colours a reader picked.
 */

import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { vars } from 'nativewind';
import type { ColorScheme } from '@chatofy/ui';
import { themeVariables } from '@/ui/theme-variables';

// Built once per scheme: a new `vars()` object per render would restyle the subtree.
const SCHEME_VARIABLES = {
  light: vars(themeVariables('light')),
  dark: vars(themeVariables('dark')),
} as const;

export function SchemeIsland({
  scheme,
  style,
  className,
  children,
}: {
  scheme: ColorScheme;
  style?: StyleProp<ViewStyle>;
  className?: string;
  children: ReactNode;
}) {
  return (
    <View className={className} style={[SCHEME_VARIABLES[scheme], style]}>
      {children}
    </View>
  );
}
