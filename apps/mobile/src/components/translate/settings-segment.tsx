/**
 * A labelled one-of-several choice in a settings sheet: web's `SegmentedControl` as
 * the app's segmented toggle group, the selected segment a readout, never the accent.
 * Tapping the selected segment changes nothing (the primitive would deselect it).
 */

import { View } from 'react-native';
import { Text } from '@/components/ui/text';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';

interface SettingsSegmentProps<V extends string> {
  label: string;
  value: V;
  options: readonly { value: V; label: string }[];
  onChange: (value: V) => void;
  disabled?: boolean;
  /**
   * Keeps the label for screen readers only, where a title right above already says
   * it — the Display settings sheet's tabs, which web draws without a caption.
   */
  hideLabel?: boolean;
}

export function SettingsSegment<V extends string>({
  label,
  value,
  options,
  onChange,
  disabled = false,
  hideLabel = false,
}: SettingsSegmentProps<V>) {
  return (
    <View className="gap-2">
      {hideLabel ? null : <Text className="font-medium">{label}</Text>}
      <ToggleGroup
        type="single"
        value={value}
        disabled={disabled}
        onValueChange={(next) => {
          const picked = options.find((option) => option.value === next);
          if (picked && picked.value !== value) onChange(picked.value);
        }}
        accessibilityLabel={label}
      >
        {options.map((option) => (
          <ToggleGroupItem
            key={option.value}
            value={option.value}
            accessibilityLabel={option.label}
          >
            <Text numberOfLines={1}>{option.label}</Text>
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </View>
  );
}
