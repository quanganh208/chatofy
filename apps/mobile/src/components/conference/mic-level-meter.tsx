/**
 * How loud the microphone is right now — the pre-join answer to "can they hear me",
 * web's `MicLevelMeter`. A readout, not a control: filled with `speaking`, the state
 * colour for sound being heard, so a moving bar reads as "it hears you" rather than
 * as an action. Scaled rather than resized, so a level change does not lay out.
 *
 * It reads the level from its store itself, so only this bar re-renders as it moves.
 */

import { useSyncExternalStore } from 'react';
import { View } from 'react-native';
import type { LevelStore } from '@/conference/level-store';

export function MicLevelMeter({
  level,
  on,
  label,
}: {
  level: LevelStore;
  /** Off reads 0 whatever the store last held. */
  on: boolean;
  label: string;
}) {
  const value = useSyncExternalStore(level.subscribe, level.get);
  const clamped = on ? Math.max(0, Math.min(1, value)) : 0;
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
