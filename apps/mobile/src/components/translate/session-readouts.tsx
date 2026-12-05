/**
 * What the conversation is doing, as readouts only, the way web's session readouts
 * draw them: the status dot and its words, and — while a conversation is open — the
 * microphone meter and the elapsed clock. At rest those two are left out: a row of
 * still bars beside "Not listening" answers no question.
 */

import { useEffect, useState, useSyncExternalStore } from 'react';
import { View } from 'react-native';
import type { ConversationStatus, PauseInterval } from '@chatofy/realtime-client';
import { Text } from '@/components/ui/text';
import { useT } from '@/i18n/locale-provider';
import { cn } from '@/lib/utils';
import { elapsedSeconds, formatElapsed, isPausedNow } from '@/translate/elapsed-time';
import type { LevelStore } from '@/translate/level-store';
import { statusKey } from '@/translate/status-text';

/** Web's bar profile: a centred peak, so a level reads as a shape, not a bar chart. */
const BARS = [
  { id: 'l3', factor: 0.34 },
  { id: 'l2', factor: 0.62 },
  { id: 'l1', factor: 0.86 },
  { id: 'c', factor: 1 },
  { id: 'r1', factor: 0.86 },
  { id: 'r2', factor: 0.62 },
  { id: 'r3', factor: 0.34 },
] as const;

/** Subscribes to the level itself: ten reports a second redraw seven bars, not the page. */
function MicMeter({ levels }: { levels: LevelStore }) {
  const t = useT();
  const level = useSyncExternalStore(levels.subscribe, levels.get);
  // Speech sits low in the 0..1 range; web scales it the same way before drawing.
  const value = Math.min(1, Math.max(0, level * 3));
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={t('web.translate.micLevel')}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100) }}
      className="h-6 flex-row items-center gap-1"
    >
      {BARS.map(({ id, factor }) => (
        <View
          key={id}
          className="w-1 rounded-full bg-muted-foreground"
          style={{ height: 4 + 18 * value * factor }}
        />
      ))}
    </View>
  );
}

function ElapsedClock({
  startedAt,
  pauses,
}: {
  startedAt: string | null;
  pauses: readonly PauseInterval[];
}) {
  const t = useT();
  const [now, setNow] = useState(() => Date.now());
  const paused = isPausedNow(pauses);
  useEffect(() => {
    if (!startedAt || paused) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [startedAt, paused]);
  if (!startedAt) return null;
  return (
    // Labelled once and never live: a reader announcing every second would drown out
    // the transcript.
    <Text
      accessibilityLabel={t('web.translate.elapsedLabel')}
      className="text-sm text-muted-foreground"
      style={{ fontVariant: ['tabular-nums'] }}
    >
      {formatElapsed(elapsedSeconds(startedAt, pauses, now))}
    </Text>
  );
}

/**
 * Web's tones, dot for dot, except that web's `busy` dot is the accent: here it is
 * ink, because the accent is the microphone's and a status dot is a readout.
 */
const DOT: Record<ConversationStatus, string> = {
  idle: 'bg-muted-foreground',
  connecting: 'bg-foreground',
  listening: 'bg-live',
  'hearing-speech': 'bg-live',
  translating: 'bg-foreground',
  playing: 'bg-speaking',
  // The microphone is off: the resting dot, never one that says it is listening.
  paused: 'bg-muted-foreground',
  finishing: 'bg-speaking',
  reconnecting: 'bg-foreground',
};

export function SessionReadouts({
  status,
  levels,
  startedAt,
  pauses,
}: {
  status: ConversationStatus;
  levels: LevelStore;
  startedAt: string | null;
  pauses: readonly PauseInterval[];
}) {
  const t = useT();
  return (
    <View className="min-h-6 flex-row flex-wrap items-center gap-3">
      <View className="flex-row items-center gap-2">
        <View className={cn('h-2 w-2 rounded-full', DOT[status])} />
        <Text className="text-sm text-prose" accessibilityLiveRegion="polite">
          {t(statusKey(status))}
        </Text>
      </View>
      {status !== 'idle' ? (
        <>
          <MicMeter levels={levels} />
          <ElapsedClock startedAt={startedAt} pauses={pauses} />
        </>
      ) : null}
    </View>
  );
}
