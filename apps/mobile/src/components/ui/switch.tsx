/**
 * An on/off control drawn from the tokens.
 *
 * On is an ink track with a light thumb; off is a hairline well with a raised thumb.
 * The ink comes from `foreground`, not `primary`: a switch that is on is a readout of
 * a state, not the screen's one action, so it must not spend the accent the style gate
 * counts. The thumb rides 2px inside the track; the whole row is the 48px target.
 */

import { Pressable, View } from 'react-native';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';
import { useElevation } from '@/ui/elevation';

interface SwitchProps {
  value: boolean;
  onValueChange: (value: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
}

export function Switch({
  value,
  onValueChange,
  label,
  description,
  disabled = false,
}: SwitchProps) {
  const lift = useElevation('sm');
  return (
    <Pressable
      onPress={() => onValueChange(!value)}
      disabled={disabled}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value, disabled }}
      className="min-h-12 flex-row items-center gap-4 py-2"
    >
      <View className="flex-1 gap-1">
        <Text className={cn('text-base', disabled && 'text-muted-foreground')}>{label}</Text>
        {description ? <Text className="text-sm text-prose">{description}</Text> : null}
      </View>
      <View
        className={cn(
          'h-8 w-14 justify-center rounded-full border px-1',
          value ? 'border-foreground bg-foreground' : 'border-input bg-muted',
          disabled && 'border-border bg-muted',
        )}
      >
        <View
          style={lift}
          className={cn(
            'h-6 w-6 rounded-full',
            value ? 'self-end bg-background' : 'self-start bg-card',
          )}
        />
      </View>
    </Pressable>
  );
}
