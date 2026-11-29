/**
 * One row of a collection: a title, an optional line under it and a value on the
 * right, divided from the next row by a hairline. Rows are a list on the page
 * ground, never cards (design guidelines, "No card on an app screen").
 *
 * A pressable row darkens to `muted` while pressed and gains a chevron, so it reads
 * as somewhere to go. The selected row is marked by weight and a thin ink bar at its
 * leading edge, never by an accent fill.
 */

import { Pressable, View } from 'react-native';
import { ChevronRight } from 'lucide-react-native';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';

interface ListRowProps {
  title: string;
  subtitle?: string;
  trailing?: string;
  onPress?: () => void;
  /** A long press, for the row's actions (rename, share, delete). */
  onLongPress?: () => void;
  selected?: boolean;
}

export function ListRow({
  title,
  subtitle,
  trailing,
  onPress,
  onLongPress,
  selected = false,
}: ListRowProps) {
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      disabled={!onPress && !onLongPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityState={{ selected }}
      className={cn(
        'min-h-14 flex-row items-center gap-4 border-b border-border py-4',
        onPress ? 'active:bg-muted' : 'active:bg-transparent',
      )}
    >
      {selected ? <View className="w-1 self-stretch rounded-full bg-accent-text" /> : null}
      <View className="flex-1 gap-1">
        <Text className={cn('text-base', selected && 'font-semibold')} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text className="text-sm text-prose" numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {trailing ? <Text className="text-sm text-muted-foreground">{trailing}</Text> : null}
      {onPress ? <Icon as={ChevronRight} className="text-muted-foreground" size={18} /> : null}
    </Pressable>
  );
}
