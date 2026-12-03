/**
 * The dock at the bottom of Translate, in thumb reach.
 *
 * Before a conversation: a large round microphone in the middle — the screen's one
 * accent — with the speak-aloud switch on its left and the voice options on its right.
 * While one runs: the middle becomes End, in the `live` colour rather than the accent
 * (it stops something; it is not the action the screen exists for), with Pause or
 * Resume on its left. Starting and ending give a firmer tick than a selection.
 *
 * Every button carries a label under it as well as its icon, because an icon alone
 * does not say "speak the translation aloud".
 */

import { ActivityIndicator, Pressable, View } from 'react-native';
import { Mic, Pause, Play, SlidersHorizontal, Square, Volume2, VolumeX } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';
import type { ConversationStatus } from '@chatofy/realtime-client';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { useT } from '@/i18n/locale-provider';
import { cn } from '@/lib/utils';
import { impactTick } from '@/native/optional-native';
import { isRunning } from '@/translate/status-text';
import { useElevation } from '@/ui/elevation';

interface TranslateControlsProps {
  status: ConversationStatus;
  starting: boolean;
  speak: boolean;
  onSpeak: (speak: boolean) => void;
  onVoice: () => void;
  onStart: () => void;
  onEnd: () => void;
  onPause: () => void;
  onResume: () => void;
}

/** A round secondary control with its label under it. */
function SideButton({
  icon,
  label,
  onPress,
  disabled = false,
  pressed,
}: {
  icon: LucideIcon;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  /** For a switch: whether it is on. */
  pressed?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole={pressed === undefined ? 'button' : 'switch'}
      accessibilityLabel={label}
      accessibilityState={pressed === undefined ? { disabled } : { disabled, checked: pressed }}
      className="w-20 items-center gap-1"
    >
      {/* The press tint comes from Pressable's own `pressed`, not an `active:` class on
          the circle: NativeWind gives a View with `active:` press handlers of its own,
          which took the touch from this Pressable and left the button dead. */}
      {({ pressed: down }) => (
        <>
          <View
            className={cn(
              'h-12 w-12 items-center justify-center rounded-full border border-border',
              disabled || down ? 'bg-muted' : 'bg-card',
            )}
          >
            <Icon as={icon} className={disabled ? 'text-muted-foreground' : 'text-foreground'} />
          </View>
          <Text
            className={cn('text-xs font-medium', disabled ? 'text-muted-foreground' : 'text-prose')}
            numberOfLines={1}
          >
            {label}
          </Text>
        </>
      )}
    </Pressable>
  );
}

export function TranslateControls({
  status,
  starting,
  speak,
  onSpeak,
  onVoice,
  onStart,
  onEnd,
  onPause,
  onResume,
}: TranslateControlsProps) {
  const t = useT();
  const lift = useElevation('md');
  const running = isRunning(status);
  const paused = status === 'paused';

  const start = () => {
    impactTick();
    onStart();
  };
  const end = () => {
    impactTick();
    onEnd();
  };

  return (
    <View className="flex-row items-start justify-center gap-6 pb-2 pt-2">
      {running ? (
        <SideButton
          icon={paused ? Play : Pause}
          label={paused ? t('web.translate.resume') : t('web.translate.pause')}
          onPress={paused ? onResume : onPause}
          disabled={status === 'finishing' || status === 'connecting'}
        />
      ) : (
        <SideButton
          icon={speak ? Volume2 : VolumeX}
          label={t('web.translate.speakTranslation')}
          onPress={() => onSpeak(!speak)}
          pressed={speak}
        />
      )}

      <View className="items-center gap-1">
        {running ? (
          <Pressable
            onPress={end}
            disabled={status === 'finishing'}
            accessibilityRole="button"
            accessibilityLabel={t('web.translate.end')}
            accessibilityState={{ disabled: status === 'finishing' }}
            style={lift}
            className="h-20 w-20 items-center justify-center rounded-full bg-live-fill active:opacity-90"
          >
            <Icon as={Square} size={26} className="text-on-live-fill" fill="currentColor" />
          </Pressable>
        ) : (
          <Pressable
            onPress={start}
            disabled={starting}
            accessibilityRole="button"
            accessibilityLabel={t('web.translate.startConversation')}
            accessibilityState={{ disabled: starting, busy: starting }}
            style={lift}
            className="h-20 w-20 items-center justify-center rounded-full bg-primary active:bg-accent-hover"
          >
            {starting ? (
              <ActivityIndicator className="text-primary-foreground" />
            ) : (
              <Icon as={Mic} size={30} className="text-primary-foreground" />
            )}
          </Pressable>
        )}
        <Text className="text-xs font-semibold" numberOfLines={1}>
          {running ? t('web.translate.end') : t('web.translate.startConversation')}
        </Text>
      </View>

      <SideButton
        icon={SlidersHorizontal}
        label={t('web.translate.voice')}
        onPress={onVoice}
        disabled={running || !speak}
      />
    </View>
  );
}
