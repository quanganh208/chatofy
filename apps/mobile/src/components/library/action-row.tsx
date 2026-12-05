/**
 * One row of an action sheet — web's menu item: an icon and a label, the whole row a
 * 56px target. A destructive action is set in the `live` colour, never filled. A row
 * that cannot be used right now stays listed, dimmed to the muted ink, with its
 * reason under the label, so an option missing for one conversation never reads as a
 * missing feature.
 */

import { Pressable, View } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';

interface ActionRowProps {
  icon?: LucideIcon;
  label: string;
  onPress: () => void;
  destructive?: boolean;
  disabled?: boolean;
  /** A muted line beside or under the label: "with minutes", or why it is off. */
  hint?: string;
}

export function ActionRow({
  icon,
  label,
  onPress,
  destructive = false,
  disabled = false,
  hint,
}: ActionRowProps) {
  const ink = disabled ? 'text-muted-foreground' : destructive ? 'text-live' : 'text-foreground';
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      accessibilityHint={hint}
      className="min-h-14 flex-row items-center gap-4 rounded-md px-2 py-2 active:bg-muted"
    >
      {icon ? <Icon as={icon} className={ink} /> : null}
      <View className="flex-1 gap-1">
        <Text className={cn('text-base', ink)}>{label}</Text>
        {hint ? <Text className="text-sm text-muted-foreground">{hint}</Text> : null}
      </View>
    </Pressable>
  );
}
