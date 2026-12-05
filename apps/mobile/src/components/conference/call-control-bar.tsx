/**
 * The call's controls, in thumb reach, as web's control bar: microphone, camera and
 * captions-and-sound as round buttons, then chat and the transcript (the phone's own
 * sheets), then Leave — the screen's one accent, with its word showing, as on web. A
 * toggle that is off reads as off at a glance — the icon crosses out and the button
 * fills with ink — because "am I muted?" must never need a second look.
 */

import { Pressable, View } from 'react-native';
import {
  FileText,
  MessageSquare,
  Mic,
  MicOff,
  SlidersHorizontal,
  Video,
  VideoOff,
  type LucideIcon,
} from 'lucide-react-native';
import type { Translate } from '@chatofy/i18n';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';
import { impactTick } from '@/native/optional-native';

interface CallControlBarProps {
  t: Translate;
  muted: boolean;
  videoEnabled: boolean;
  onToggleMute: () => void;
  onToggleVideo: () => void;
  onShowListening: () => void;
  onShowChat: () => void;
  onShowTranscript: () => void;
  onLeave: () => void;
}

export function CallControlBar({
  t,
  muted,
  videoEnabled,
  onToggleMute,
  onToggleVideo,
  onShowListening,
  onShowChat,
  onShowTranscript,
  onLeave,
}: CallControlBarProps) {
  return (
    <View className="flex-row items-center justify-between gap-1 border-t border-border bg-background px-2 py-2">
      <RoundButton
        icon={muted ? MicOff : Mic}
        label={muted ? t('common.conference.unmuteMic') : t('common.conference.muteMic')}
        off={muted}
        onPress={() => {
          impactTick();
          onToggleMute();
        }}
      />
      <RoundButton
        icon={videoEnabled ? Video : VideoOff}
        label={
          videoEnabled ? t('common.conference.disableCamera') : t('common.conference.enableCamera')
        }
        off={!videoEnabled}
        onPress={onToggleVideo}
      />
      <RoundButton
        icon={SlidersHorizontal}
        label={t('web.conference.soundCaptionsTitle')}
        onPress={onShowListening}
      />
      <RoundButton
        icon={MessageSquare}
        label={t('mobile.conference.showChat')}
        onPress={onShowChat}
      />
      <RoundButton
        icon={FileText}
        label={t('mobile.conference.showTranscript')}
        onPress={onShowTranscript}
      />
      <Pressable
        onPress={onLeave}
        accessibilityRole="button"
        className="h-12 min-w-16 items-center justify-center rounded-full bg-primary px-4 active:bg-accent-hover"
      >
        <Text className="text-base font-semibold text-primary-foreground" numberOfLines={1}>
          {t('common.conference.leave')}
        </Text>
      </Pressable>
    </View>
  );
}

function RoundButton({
  icon,
  label,
  onPress,
  off = false,
}: {
  icon: LucideIcon;
  label: string;
  onPress: () => void;
  off?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      className={cn(
        'h-12 w-12 items-center justify-center rounded-full border',
        off
          ? 'border-foreground bg-foreground active:opacity-90'
          : 'border-border bg-card active:bg-muted',
      )}
    >
      <Icon as={icon} size={20} className={off ? 'text-background' : 'text-foreground'} />
    </Pressable>
  );
}
