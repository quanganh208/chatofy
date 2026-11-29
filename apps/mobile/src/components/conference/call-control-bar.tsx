/**
 * The call's controls, in thumb reach: microphone, camera, chat, transcript and
 * people as round buttons, then Leave in the live colour. A toggle that is off reads
 * as off at a glance — the icon crosses out and the button fills with ink — because
 * "am I muted?" must never need a second look.
 *
 * Leave is filled with `live`, not the accent: ending a call is not what the call
 * screen exists for, and the style gate counts `primary`.
 */

import { Pressable, View } from 'react-native';
import {
  FileText,
  MessageSquare,
  Mic,
  MicOff,
  PhoneOff,
  Users,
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
  participantCount: number;
  onToggleMute: () => void;
  onToggleVideo: () => void;
  onShowChat: () => void;
  onShowTranscript: () => void;
  onShowParticipants: () => void;
  onLeave: () => void;
}

export function CallControlBar({
  t,
  muted,
  videoEnabled,
  participantCount,
  onToggleMute,
  onToggleVideo,
  onShowChat,
  onShowTranscript,
  onShowParticipants,
  onLeave,
}: CallControlBarProps) {
  return (
    <View className="flex-row items-center justify-between gap-2 border-t border-border bg-background px-4 py-2">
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
        icon={MessageSquare}
        label={t('mobile.conference.showChat')}
        onPress={onShowChat}
      />
      <RoundButton
        icon={FileText}
        label={t('mobile.conference.showTranscript')}
        onPress={onShowTranscript}
      />
      <RoundButton
        icon={Users}
        label={`${t('common.conference.participants')} (${participantCount})`}
        badge={participantCount}
        onPress={onShowParticipants}
      />
      <Pressable
        onPress={onLeave}
        accessibilityRole="button"
        accessibilityLabel={t('common.conference.leave')}
        className="h-12 min-w-16 flex-row items-center justify-center rounded-full bg-live-fill px-4 active:opacity-90"
      >
        <Icon as={PhoneOff} size={20} className="text-on-live-fill" />
      </Pressable>
    </View>
  );
}

function RoundButton({
  icon,
  label,
  onPress,
  off = false,
  badge,
}: {
  icon: LucideIcon;
  label: string;
  onPress: () => void;
  off?: boolean;
  badge?: number;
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
      {badge !== undefined && badge > 1 ? (
        <View className="absolute -right-1 -top-1 h-5 min-w-5 items-center justify-center rounded-full border border-border bg-background px-1">
          <Text className="text-xs font-semibold">{badge}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}
