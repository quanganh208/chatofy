/**
 * Home's ways in: one hairline box of large rows, each an icon in a well, a name, a
 * line saying what it is for, and a chevron.
 *
 * A hairline box with no shadow, like web's Settings groups, rather than a card: the
 * rows are places to go, not objects to act on, and Home spends no elevated surface.
 * None of them is filled with the accent — Home is where a task is chosen, and the
 * accent belongs to the one action inside the screen each row opens.
 */

import { Pressable, View } from 'react-native';
import { ChevronRight, type LucideIcon } from 'lucide-react-native';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';

export interface Entry {
  icon: LucideIcon;
  title: string;
  hint: string;
  onPress: () => void;
}

export function EntryList({ entries }: { entries: Entry[] }) {
  return (
    <View className="overflow-hidden rounded-lg border border-border bg-card">
      {entries.map((entry, index) => (
        <Pressable
          key={entry.title}
          onPress={entry.onPress}
          accessibilityRole="button"
          accessibilityHint={entry.hint}
          className={cn(
            'min-h-16 flex-row items-center gap-4 px-4 py-4 active:bg-muted',
            index > 0 && 'border-t border-border',
          )}
        >
          <View className="h-12 w-12 items-center justify-center rounded-md bg-muted">
            <Icon as={entry.icon} size={22} className="text-foreground" />
          </View>
          <View className="flex-1 gap-1">
            <Text className="text-md font-semibold">{entry.title}</Text>
            <Text className="text-sm text-prose">{entry.hint}</Text>
          </View>
          <Icon as={ChevronRight} size={18} className="text-muted-foreground" />
        </Pressable>
      ))}
    </View>
  );
}
