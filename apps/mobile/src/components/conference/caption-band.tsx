/**
 * Captions for the call, under the video and above the controls: each person
 * speaking now, their name and what they are saying in the reader's language. The
 * hook owns each caption's life — partial frames replace it, a final frame or a
 * timeout clears it — so this is a pure readout and a caption that never gets its
 * final frame cannot stick.
 *
 * The reader's captions setting decides whether it is drawn at all and how large
 * (S to XL, web's four sizes on the app's own type roles). At most the two who began
 * speaking last, so the band never pushes the video away. Nothing is drawn when
 * nobody is speaking.
 */

import { View } from 'react-native';
import type { CaptionSize } from '@/conference/call-preferences';
import type { PeerState } from '@/conference/use-conference-native';
import { Text } from '@/components/ui/text';

const MAX_SPEAKERS = 2;

/** Web's sizes (hint, body, translation, heading) as the mobile type scale names them. */
const SIZE_CLASS: Record<CaptionSize, string> = {
  sm: 'text-sm',
  md: 'text-base',
  lg: 'text-md',
  xl: 'text-lg',
};

export function CaptionBand({
  peers,
  captions,
  size,
}: {
  peers: Map<string, PeerState>;
  captions: boolean;
  size: CaptionSize;
}) {
  if (!captions) return null;
  const speaking = [...peers.entries()]
    .filter(([, peer]) => Boolean(peer.subtitle))
    .sort(([, a], [, b]) => a.subtitleSince - b.subtitleSince)
    .slice(-MAX_SPEAKERS);
  if (speaking.length === 0) return null;

  return (
    <View
      className="gap-2 border-t border-border bg-card px-4 py-2"
      accessibilityLiveRegion="polite"
    >
      {speaking.map(([socketId, peer]) => (
        <View key={socketId} className="gap-1">
          <Text className="text-xs font-semibold uppercase text-muted-foreground" numberOfLines={1}>
            {peer.displayName}
          </Text>
          <Text className={`${SIZE_CLASS[size]} font-medium`} numberOfLines={3}>
            {peer.subtitle}
          </Text>
        </View>
      ))}
    </View>
  );
}
