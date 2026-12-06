/**
 * Play, scrub and the elapsed time of a conversation's recording, in its page's facts
 * — web's recording controls. Presentational: the player lives with the page, because
 * the transcript's times seek the same player.
 *
 * Play is outline, never filled: the screen's one accent is Generate on the Minutes
 * pane. The scrubber's filled part is ink (`foreground`), a readout of where playback
 * is, not an action. It moves in whole seconds, as web's slider steps, and a screen
 * reader adjusts it by the same step.
 */

import { useEffect, useState } from 'react';
import {
  AccessibilityInfo,
  Platform,
  Pressable,
  View,
  type GestureResponderEvent,
} from 'react-native';
import { Pause, Play } from 'lucide-react-native';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import type { RecordingPlayer } from '@/history/use-recording-player';
import { formatOffset } from '@/history/transcript-time';
import { useT } from '@/i18n/locale-provider';

const STEP_MS = 1000;

interface RecordingControlsProps {
  player: RecordingPlayer;
  /** The scrubber's span: the stored duration, see the conversation page. */
  totalMs: number;
}

export function RecordingControls({ player, totalMs }: RecordingControlsProps) {
  const t = useT();
  // Never 0: a capture that stopped the instant it started has no range to drag.
  const max = Math.max(totalMs, 1);
  const position = Math.min(player.positionMs, totalMs);
  // After a second failure to open it, play cannot help: say so, and turn play off.
  const failedLine = t(
    player.unplayable ? 'mobile.history.recordingUnplayable' : 'mobile.history.recordingLoadFailed',
  );
  const playDisabled = player.loading || player.unplayable;

  // Web's line is a `role="status"`; a live region is Android-only, so iOS is told.
  useEffect(() => {
    if (player.failed && Platform.OS === 'ios') {
      AccessibilityInfo.announceForAccessibility(failedLine);
    }
  }, [player.failed, failedLine]);

  return (
    <View className="gap-2">
      <View className="flex-row items-center gap-4">
        <Pressable
          onPress={player.toggle}
          disabled={playDisabled}
          accessibilityRole="button"
          accessibilityLabel={t(
            player.playing ? 'web.history.pauseRecording' : 'web.history.playRecording',
          )}
          accessibilityState={{ disabled: playDisabled, busy: player.loading }}
          className="h-12 w-12 items-center justify-center rounded-md border border-border bg-secondary active:bg-accent-subtle"
        >
          <Icon
            as={player.playing ? Pause : Play}
            size={18}
            className={playDisabled ? 'text-muted-foreground' : 'text-foreground'}
          />
        </Pressable>
        <Scrubber
          valueMs={position}
          maxMs={max}
          label={t('web.history.recordingLabel')}
          onChange={player.scrubTo}
        />
        <Text className="text-sm tabular-nums text-muted-foreground">
          {`${formatOffset(player.positionMs)} / ${formatOffset(totalMs)}`}
        </Text>
      </View>
      {player.failed ? (
        <Text accessibilityLiveRegion="polite" className="text-sm text-muted-foreground">
          {failedLine}
        </Text>
      ) : null}
    </View>
  );
}

function Scrubber({
  valueMs,
  maxMs,
  label,
  onChange,
}: {
  valueMs: number;
  maxMs: number;
  label: string;
  onChange: (ms: number) => void;
}) {
  const [width, setWidth] = useState(0);
  const fraction = Math.min(1, Math.max(0, valueMs / maxMs));

  const moveTo = (event: GestureResponderEvent) => {
    if (width <= 0) return;
    const at = Math.min(1, Math.max(0, event.nativeEvent.locationX / width));
    onChange(Math.round((at * maxMs) / STEP_MS) * STEP_MS);
  };

  return (
    <View
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      // A drag along the bar keeps it, rather than handing it to the page's scroll.
      onResponderTerminationRequest={() => false}
      onResponderGrant={moveTo}
      onResponderMove={moveTo}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{
        min: 0,
        max: Math.round(maxMs / 1000),
        now: Math.round(valueMs / 1000),
        text: formatOffset(valueMs),
      }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(event) => {
        const delta = event.nativeEvent.actionName === 'increment' ? STEP_MS : -STEP_MS;
        onChange(Math.min(maxMs, Math.max(0, valueMs + delta)));
      }}
      className="h-12 flex-1 justify-center"
    >
      <View className="h-1 overflow-hidden rounded-full bg-muted">
        <View className="h-1 bg-foreground" style={{ width: `${fraction * 100}%` }} />
      </View>
    </View>
  );
}
