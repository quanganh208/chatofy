/**
 * A titled region of the Home tab: a small heading, an optional link at its right
 * ("See all"), and the content under it on the page ground.
 */

import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '@/components/ui/text';

interface HomeSectionProps {
  title: string;
  action?: { label: string; onPress: () => void };
  children: ReactNode;
}

export function HomeSection({ title, action, children }: HomeSectionProps) {
  return (
    <View className="gap-2">
      <View className="min-h-12 flex-row items-center justify-between">
        <Text variant="h3" accessibilityRole="header">
          {title}
        </Text>
        {action ? (
          <Pressable
            onPress={action.onPress}
            accessibilityRole="link"
            className="min-h-12 justify-center px-2 active:bg-muted"
          >
            <Text className="text-sm font-medium text-accent-text underline">{action.label}</Text>
          </Pressable>
        ) : null}
      </View>
      {children}
    </View>
  );
}
