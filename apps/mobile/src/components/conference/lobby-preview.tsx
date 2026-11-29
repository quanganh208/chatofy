/**
 * The lobby's look at yourself before joining: the camera preview with the two
 * switches a video-call app puts on it — microphone and camera. What is chosen here
 * is how the call starts; both stay switchable inside the call.
 *
 * A switch that is off is drawn filled with ink, the same as in the call's control
 * bar, so "off" reads the same before and after joining.
 */

import { Pressable, View } from 'react-native';
import { RTCView, type MediaStream } from 'react-native-webrtc';
import { Mic, MicOff, Video, VideoOff, type LucideIcon } from 'lucide-react-native';
import type { Translate } from '@chatofy/i18n';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';

const PREVIEW = { width: '100%', aspectRatio: 4 / 3 } as const;

function MediaSwitch({
  on,
  icon,
  offIcon,
  onLabel,
  offLabel,
  onToggle,
}: {
  on: boolean;
  icon: LucideIcon;
  offIcon: LucideIcon;
  /** Says what pressing does while on (e.g. "Turn off microphone"). */
  onLabel: string;
  offLabel: string;
  onToggle: () => void;
}) {
  return (
    <Pressable
      onPress={onToggle}
      accessibilityRole="switch"
      accessibilityLabel={on ? onLabel : offLabel}
      accessibilityState={{ checked: on }}
      className={cn(
        'h-12 w-12 items-center justify-center rounded-full border',
        on
          ? 'border-border bg-card active:bg-muted'
          : 'border-foreground bg-foreground active:opacity-90',
      )}
    >
      <Icon
        as={on ? icon : offIcon}
        size={20}
        className={on ? 'text-foreground' : 'text-background'}
      />
    </Pressable>
  );
}

export function LobbyPreview({
  t,
  stream,
  micOn,
  cameraOn,
  onMic,
  onCamera,
}: {
  t: Translate;
  stream: MediaStream | null;
  micOn: boolean;
  cameraOn: boolean;
  onMic: () => void;
  onCamera: () => void;
}) {
  return (
    <View className="overflow-hidden rounded-lg border border-border bg-muted">
      {cameraOn && stream ? (
        <RTCView streamURL={stream.toURL()} style={PREVIEW} objectFit="cover" mirror />
      ) : (
        <View style={PREVIEW} className="items-center justify-center gap-2">
          <Icon as={VideoOff} className="text-muted-foreground" />
          <Text className="text-sm text-muted-foreground">
            {cameraOn ? t('web.conference.noCameraPreview') : t('common.conference.cameraOff')}
          </Text>
        </View>
      )}
      <View className="absolute bottom-4 left-0 right-0 flex-row justify-center gap-4">
        <MediaSwitch
          on={micOn}
          icon={Mic}
          offIcon={MicOff}
          onLabel={t('common.conference.muteMic')}
          offLabel={t('common.conference.unmuteMic')}
          onToggle={onMic}
        />
        <MediaSwitch
          on={cameraOn}
          icon={Video}
          offIcon={VideoOff}
          onLabel={t('common.conference.disableCamera')}
          offLabel={t('common.conference.enableCamera')}
          onToggle={onCamera}
        />
      </View>
    </View>
  );
}
