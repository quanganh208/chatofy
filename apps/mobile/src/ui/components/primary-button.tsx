/**
 * The one filled action a screen exists to offer — the accent, in ink. The style
 * gate counts it, and allows one per screen state.
 *
 * Busy shows a spinner in place of the label and refuses presses. Disabled keeps the
 * label readable at full contrast on a muted fill rather than fading the whole
 * button, which would put the text under its contrast floor.
 */

import { ActivityIndicator, Pressable } from 'react-native';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';
import { useElevation } from '@/ui/elevation';

interface PrimaryButtonProps {
  label: string;
  onPress: () => void;
  busy?: boolean;
  disabled?: boolean;
  /** The spoken name when it must say more than the label (a price, say). */
  accessibilityLabel?: string;
}

export function PrimaryButton({
  label,
  onPress,
  busy = false,
  disabled = false,
  accessibilityLabel,
}: PrimaryButtonProps) {
  const lift = useElevation('sm');
  const inactive = busy || disabled;
  return (
    <Pressable
      onPress={onPress}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: inactive, busy }}
      style={disabled ? undefined : lift}
      className={cn(
        'min-h-12 items-center justify-center rounded-md px-4',
        disabled ? 'bg-muted active:bg-muted' : 'bg-primary active:bg-accent-hover',
      )}
    >
      {busy ? (
        // NativeWind hands the text colour to the spinner's `color`: the label's ink.
        <ActivityIndicator className="text-primary-foreground" />
      ) : (
        <Text
          className={cn(
            'text-base font-semibold',
            disabled ? 'text-muted-foreground' : 'text-primary-foreground',
          )}
        >
          {label}
        </Text>
      )}
    </Pressable>
  );
}
