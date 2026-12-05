/**
 * A look at yourself before joining, as web's pre-join preview: the camera picture
 * with your name over it, or — with no picture — your initials in the dawn ring over
 * "Camera is off"; then the microphone and camera switches on top of it, and the
 * microphone meter under it.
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
import type { LevelStore } from '@/conference/level-store';
import { cn } from '@/lib/utils';
import { onVideoText, overVideo } from '@/ui/elevation';
import { DawnInitials } from './dawn-initials';
import { MicLevelMeter } from './mic-level-meter';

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
  /** Says what pressing does while on (e.g. "Mute microphone"). */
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

export function PreJoinPreview({
  t,
  name,
  stream,
  micOn,
  camOn,
  level,
  onMic,
  onCamera,
}: {
  t: Translate;
  name: string;
  stream: MediaStream | null;
  micOn: boolean;
  camOn: boolean;
  level: LevelStore;
  onMic: () => void;
  onCamera: () => void;
}) {
  const shownName = name.trim();
  const showVideo = camOn && stream !== null && stream.getVideoTracks().length > 0;
  return (
    <View className="gap-2">
      <View className="overflow-hidden rounded-lg bg-muted">
        {showVideo ? (
          <View style={PREVIEW}>
            <RTCView streamURL={stream.toURL()} style={PREVIEW} objectFit="cover" mirror />
            {shownName ? (
              <View
                style={overVideo}
                pointerEvents="none"
                className="absolute left-4 top-2 max-w-[85%] rounded-md px-2 py-1"
              >
                <Text style={onVideoText} className="text-base font-medium" numberOfLines={1}>
                  {shownName}
                </Text>
              </View>
            ) : null}
          </View>
        ) : (
          <View style={PREVIEW} className="items-center justify-center gap-2 pb-12">
            {shownName ? <DawnInitials name={shownName} size={96} /> : null}
            <Text className="text-base text-muted-foreground">
              {t('web.conference.noCameraPreview')}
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
            on={camOn}
            icon={Video}
            offIcon={VideoOff}
            onLabel={t('common.conference.disableCamera')}
            offLabel={t('common.conference.enableCamera')}
            onToggle={onCamera}
          />
        </View>
      </View>
      <MicLevelMeter level={level} on={micOn} label={t('web.conference.micLevel')} />
    </View>
  );
}
