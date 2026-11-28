/**
 * A titled group of settings: a small heading, then its rows in a hairline box with
 * no fill and no shadow — the way web's Settings dialog groups rows. A box is a
 * boundary on the page ground, not a card, so it spends no elevated surface.
 */

import type { ReactNode } from 'react';
import { View } from 'react-native';
import { Text } from '@/components/ui/text';

interface SettingsGroupProps {
  title?: string;
  /** A line under the box: what the group does, or a consequence. */
  footer?: string;
  children: ReactNode;
}

export function SettingsGroup({ title, footer, children }: SettingsGroupProps) {
  return (
    <View className="gap-2">
      {title ? (
        <Text
          accessibilityRole="header"
          className="px-1 text-xs font-semibold uppercase text-muted-foreground"
        >
          {title}
        </Text>
      ) : null}
      <View className="overflow-hidden rounded-lg border border-border">{children}</View>
      {footer ? <Text className="px-1 text-sm text-prose">{footer}</Text> : null}
    </View>
  );
}

/** A plain row inside a group, padded to the group's gutter, a hairline under it. */
export function SettingsRow({ children, last = false }: { children: ReactNode; last?: boolean }) {
  return (
    <View className={last ? 'px-4 py-2' : 'border-b border-border px-4 py-2'}>{children}</View>
  );
}
