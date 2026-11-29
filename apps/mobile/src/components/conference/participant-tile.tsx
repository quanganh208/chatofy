/**
 * One person in the call: their video filling the tile, or their initial when the
 * camera is off; their name and a muted mark on a dark chip over the picture. Someone
 * speaking (a caption is live for them) gets an ink edge — the speaker is found by
 * the eye before the caption is read. A tap focuses the tile, a second returns.
 */

import { Pressable, View } from 'react-native';
import { RTCView, type MediaStream } from 'react-native-webrtc';
import { MicOff } from 'lucide-react-native';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';
import { onVideoText, overVideo } from '@/ui/elevation';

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
  const initial = label.trim().charAt(0).toLocaleUpperCase() || '?';
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={focusLabel ? `${label}, ${focusLabel}` : label}
      style={fixedAspect ? ASPECT : FILL}
      className={cn(
        'overflow-hidden rounded-lg bg-muted',
        speaking ? 'border-2 border-foreground' : 'border border-border',
      )}
    >
      {videoEnabled ? (
        <RTCView streamURL={stream.toURL()} style={FILL} objectFit="cover" mirror={mirror} />
      ) : (
        <View className="flex-1 items-center justify-center">
          <View className="h-20 w-20 items-center justify-center rounded-full border border-border bg-card">
            <Text className="text-xl font-semibold">{initial}</Text>
          </View>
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
