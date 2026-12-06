/**
 * One person in the call: their video filling the tile, or — with no picture (camera
 * off, or joined audio only) — their initials in the dawn ring, the pre-join look;
 * their name and a muted mark on a dark chip over the picture. Someone speaking (a
 * caption is live for them, or the reader while their own speech is being
 * translated) gets a `speaking` edge, a readout like web's ring — the speaker is
 * found by the eye before the caption is read. A tap focuses the tile, a second
 * returns.
 */

import { Pressable, View } from 'react-native';
import { RTCView, type MediaStream } from 'react-native-webrtc';
import { MicOff } from 'lucide-react-native';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';
import { onVideoText, overVideo } from '@/ui/elevation';
import { DawnInitials } from './dawn-initials';

interface ParticipantTileProps {
  stream: MediaStream;
  label: string;
  /** Mirror the local preview; remote tiles are not mirrored. */
  mirror?: boolean;
  muted?: boolean;
  videoEnabled?: boolean;
  speaking?: boolean;
  /** Show the `translating…` badge on this tile (local tile only). */
  translating?: boolean;
  translatingLabel?: string;
  /** Fixed aspect when the grid scrolls; otherwise the tile fills its cell. */
  fixedAspect?: boolean;
  onPress?: () => void;
  focusLabel?: string;
}

const FILL = { flex: 1 } as const;
const ASPECT = { width: '100%', aspectRatio: 3 / 4 } as const;

export function ParticipantTile({
  stream,
  label,
  mirror = false,
  muted = false,
  videoEnabled = true,
  speaking = false,
  translating = false,
  translatingLabel = '',
  fixedAspect = false,
  onPress,
  focusLabel,
}: ParticipantTileProps) {
  // "On" is what the person asked for; a track is what is actually arriving.
  const hasPicture = videoEnabled && stream.getVideoTracks().length > 0;
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={focusLabel ? `${label}, ${focusLabel}` : label}
      style={fixedAspect ? ASPECT : FILL}
      className={cn(
        'overflow-hidden rounded-lg bg-muted',
        speaking ? 'border-2 border-speaking' : 'border border-border',
      )}
    >
      {hasPicture ? (
        <RTCView streamURL={stream.toURL()} style={FILL} objectFit="cover" mirror={mirror} />
      ) : (
        <View className="flex-1 items-center justify-center">
          <DawnInitials name={label} size={80} />
        </View>
      )}

      {translating ? (
        <View
          style={overVideo}
          pointerEvents="none"
          className="absolute right-2 top-2 rounded-md px-2 py-1"
        >
          <Text style={onVideoText} className="text-xs font-medium">
            {translatingLabel}
          </Text>
        </View>
      ) : null}

      <View
        style={overVideo}
        pointerEvents="none"
        className="absolute bottom-2 left-2 max-w-[85%] flex-row items-center gap-1 rounded-md px-2 py-1"
      >
        {muted ? <Icon as={MicOff} size={14} color={String(onVideoText.color)} /> : null}
        <Text style={onVideoText} className="text-sm font-medium" numberOfLines={1}>
          {label}
        </Text>
      </View>
    </Pressable>
  );
}
