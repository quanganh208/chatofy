/**
 * How loud the microphone is right now — the pre-join answer to "can they hear me",
 * web's `MicLevelMeter`. A readout, not a control: filled with `speaking`, the state
 * colour for sound being heard, so a moving bar reads as "it hears you" rather than
 * as an action. Scaled rather than resized, so a level change does not lay out.
 */

import { View } from 'react-native';

export function MicLevelMeter({ level, label }: { level: number; label: string }) {
  const clamped = Math.max(0, Math.min(1, level));
  const percent = Math.round(clamped * 100);
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: percent }}
      className="h-2 w-full overflow-hidden rounded-full bg-muted"
    >
      <View
        className="h-full w-full bg-speaking"
        style={{ transformOrigin: 'left', transform: [{ scaleX: clamped }] }}
      />
    </View>
  );
}
