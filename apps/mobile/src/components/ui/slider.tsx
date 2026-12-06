/**
 * Slider — a value along a track, dragged or tapped, for volume and opacity: web's
 * shadcn `Slider` on a phone.
 *
 * Not generated: React Native Reusables has no slider (`add slider` answers that the
 * registry has no such item), and a native slider package would need a new development
 * build. It is drawn here on React Native's own responder system, which works inside a
 * `Modal` (a `BottomSheet`) where a gesture-handler root does not reach on Android.
 *
 * Re-skinned as web's: a hairline `border` track with a `foreground` range and a `card`
 * thumb lifted at `sm`. The range is a readout, never `bg-primary` — a slider is not
 * the screen's one action, and the style gate would count a literal accent fill. The
 * row is 48px tall, the touch target, whatever the drawn track's height. `stepped`
 * marks each stop on the track, as web's stepped slider does.
 *
 * Accessible as `adjustable`: a screen reader's swipe up and down moves it one step.
 */

import { useRef, useState } from 'react';
import { View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import { cn } from '@/lib/utils';
import { useElevation } from '@/ui/elevation';
import { snapToStep } from './slider-step';

interface SliderProps {
  value: number;
  min: number;
  max: number;
  step: number;
  onValueChange: (value: number) => void;
  /** The spoken name; the value is read with it, as `valueText` when given. */
  accessibilityLabel: string;
  /** What a screen reader says for the value ("80%"); the number when absent. */
  valueText?: string;
  disabled?: boolean;
  /** Draws a dot at each stop. */
  stepped?: boolean;
  className?: string;
}

const THUMB = 24;

/** How far a finger travels sideways before a touch counts as a drag, px. */
const DRAG_SLOP = 8;

export function Slider({
  value,
  min,
  max,
  step,
  onValueChange,
  accessibilityLabel,
  valueText,
  disabled = false,
  stepped = false,
  className,
}: SliderProps) {
  const lift = useElevation('sm');
  const [width, setWidth] = useState(0);
  const draggingRef = useRef(false);
  const originRef = useRef({ x: 0, y: 0 });
  const span = max - min || 1;
  const fraction = Math.min(1, Math.max(0, (value - min) / span));
  // The thumb travels inside the track, so its centre never leaves it.
  const travel = Math.max(0, width - THUMB);

  const set = (next: number) => {
    const snapped = snapToStep(next, min, max, step);
    if (snapped !== value) onValueChange(snapped);
  };
  const fromTouch = (event: GestureResponderEvent) => {
    if (travel === 0) return;
    const x = event.nativeEvent.locationX - THUMB / 2;
    set(min + (Math.min(travel, Math.max(0, x)) / travel) * span);
  };

  const stops = stepped ? Math.round(span / step) + 1 : 0;

  return (
    <View
      className={cn('min-h-12 justify-center', className)}
      onLayout={(event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width)}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      accessibilityValue={{ min, max, now: value, ...(valueText ? { text: valueText } : {}) }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(event) => {
        if (disabled) return;
        if (event.nativeEvent.actionName === 'increment') set(value + step);
        if (event.nativeEvent.actionName === 'decrement') set(value - step);
      }}
      // A tap sets the value at once; a drag is the slider's only once it runs
      // sideways past the slop, so a vertical swipe that starts on the track still scrolls the sheet.
      onStartShouldSetResponder={() => !disabled}
      onMoveShouldSetResponder={() => !disabled}
      onResponderGrant={(event) => {
        draggingRef.current = false;
        originRef.current = { x: event.nativeEvent.pageX, y: event.nativeEvent.pageY };
        fromTouch(event);
      }}
      onResponderMove={(event) => {
        const dx = Math.abs(event.nativeEvent.pageX - originRef.current.x);
        const dy = Math.abs(event.nativeEvent.pageY - originRef.current.y);
        if (!draggingRef.current && dx > DRAG_SLOP && dx > dy) draggingRef.current = true;
        // A vertical swipe on its way to the scroll view moves nothing.
        if (draggingRef.current) fromTouch(event);
      }}
      // Until it drags sideways, a scroll may take the touch.
      onResponderTerminationRequest={() => !draggingRef.current}
      onResponderRelease={() => {
        draggingRef.current = false;
      }}
      onResponderTerminate={() => {
        draggingRef.current = false;
      }}
    >
      <View pointerEvents="none" className="h-1 justify-center rounded-full bg-border">
        <View
          className={cn('h-1 rounded-full', disabled ? 'bg-border-strong' : 'bg-foreground')}
          style={{ width: THUMB / 2 + fraction * travel }}
        />
        {stops > 1 ? (
          <View
            className="absolute inset-x-0 flex-row justify-between"
            style={{ paddingHorizontal: THUMB / 2 - 2 }}
          >
            {Array.from({ length: stops }, (_, index) => (
              <View key={index} className="h-1 w-1 rounded-full bg-card" />
            ))}
          </View>
        ) : null}
      </View>
      <View
        pointerEvents="none"
        style={[
          lift,
          { position: 'absolute', left: fraction * travel, width: THUMB, height: THUMB },
        ]}
        className={cn(
          'rounded-full border bg-card',
          disabled ? 'border-border' : 'border-border-control',
        )}
      />
    </View>
  );
}
