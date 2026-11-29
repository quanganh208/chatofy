/**
 * An icon button for a header's right side: 48px to touch, the icon in ink, and a
 * label for a screen reader, since the icon alone does not say what it does.
 */

import { Pressable } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';
import { Icon } from '@/components/ui/icon';

interface HeaderActionProps {
  icon: LucideIcon;
  label: string;
  onPress: () => void;
}

export function HeaderAction({ icon, label, onPress }: HeaderActionProps) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={4}
      className="h-12 w-12 items-center justify-center rounded-full active:bg-muted"
    >
      <Icon as={icon} className="text-foreground" />
    </Pressable>
  );
}
