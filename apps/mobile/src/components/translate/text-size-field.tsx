/**
 * The transcript's text size, web's field: a stepped slider over the ten steps between
 * a small and a large "A". The two letters are for the eye only; the slider's own name
 * and value ("3 of 10") are what a screen reader hears.
 */

import { View } from 'react-native';
import { Slider } from '@/components/ui/slider';
import { Text } from '@/components/ui/text';
import { TEXT_SIZE_STEPS } from '@/translate/display-settings';

export function TextSizeField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (textSize: number) => void;
}) {
  return (
    <View className="gap-2">
      <Text className="font-medium">{label}</Text>
      <View className="flex-row items-center gap-3">
        <Text aria-hidden importantForAccessibility="no" className="text-xs text-muted-foreground">
          A
        </Text>
        <Slider
          className="flex-1"
          stepped
          value={value}
          min={1}
          max={TEXT_SIZE_STEPS}
          step={1}
          accessibilityLabel={label}
          valueText={`${value} / ${TEXT_SIZE_STEPS}`}
          onValueChange={onChange}
        />
        <Text aria-hidden importantForAccessibility="no" className="text-lg text-muted-foreground">
          A
        </Text>
      </View>
    </View>
  );
}
