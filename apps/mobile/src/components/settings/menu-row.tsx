/**
 * A way into a settings page: an icon, the page's name, what it holds in one line, and
 * a chevron. 56px tall at least, the whole row the target. Used inside a
 * `SettingsGroup`, which draws the box; `last` drops the hairline under the final row.
 */

import { Pressable, View } from 'react-native';
import { ChevronRight, type LucideIcon } from 'lucide-react-native';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';

interface MenuRowProps {
  icon: LucideIcon;
  title: string;
  description?: string;
  onPress: () => void;
  last?: boolean;
  /** For a row that ends something (sign out): the icon and title in the live colour. */
  destructive?: boolean;
  /** No chevron: the row acts here rather than opening a page. */
  action?: boolean;
  /** Refuses presses, says so to a screen reader, and draws in muted ink. */
  disabled?: boolean;
}

export function MenuRow({
  icon,
  title,
  description,
  onPress,
  last = false,
  destructive = false,
  action = false,
  disabled = false,
}: MenuRowProps) {
  const ink = disabled ? 'text-muted-foreground' : destructive ? 'text-live' : 'text-foreground';
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      accessibilityHint={description}
      className={cn(
        'min-h-14 flex-row items-center gap-4 px-4 py-2 active:bg-muted',
        !last && 'border-b border-border',
      )}
    >
      <Icon as={icon} className={ink} />
      <View className="flex-1 gap-1">
        <Text className={cn('text-base font-medium', ink)}>{title}</Text>
        {description ? (
          <Text className="text-sm text-prose" numberOfLines={2}>
            {description}
          </Text>
        ) : null}
      </View>
      {action ? null : <Icon as={ChevronRight} size={18} className="text-muted-foreground" />}
    </Pressable>
  );
}
