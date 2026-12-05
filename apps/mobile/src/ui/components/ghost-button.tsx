/**
 * Every action that is not the screen's one accent: an outlined quiet button, or a
 * link. Same props as before the move to `className`, so callers did not change.
 *
 * The link is underlined at rest, because the accent is the colour of text and
 * colour alone cannot mark it (design guidelines, "Accent"). Destructive actions
 * take the `live` colour on the label, never a red fill — that is for a confirm.
 */

import { Pressable } from 'react-native';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';
import { useElevation } from '@/ui/elevation';

interface GhostButtonProps {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  variant?: 'outline' | 'link';
  destructive?: boolean;
  /** The spoken name when it must say more than the label (a price, say). */
  accessibilityLabel?: string;
}

export function GhostButton({
  label,
  onPress,
  disabled = false,
  variant = 'outline',
  destructive = false,
  accessibilityLabel,
}: GhostButtonProps) {
  const lift = useElevation('sm');
  const outline = variant === 'outline';
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      style={outline && !disabled ? lift : undefined}
      className={cn(
        'min-h-12 items-center justify-center rounded-md px-4',
        outline ? 'border border-border bg-secondary active:bg-accent-subtle' : 'active:bg-muted',
      )}
    >
      <Text
        className={cn(
          'text-base font-medium',
          destructive ? 'text-live' : 'text-foreground',
          !outline && 'underline',
          disabled && 'text-muted-foreground',
        )}
      >
        {label}
      </Text>
    </Pressable>
  );
}
