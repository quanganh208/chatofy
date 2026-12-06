/**
 * Everyone's video, filling the space between the room's top bar and its captions:
 * the reader first, then each peer, laid out by `gridShape` (one fills the screen,
 * two stack, up to six tile 2×n; past six the grid scrolls). Tapping a tile focuses
 * it — it alone fills the stage — and tapping it again brings the grid back.
 */

import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import type { MediaStream } from 'react-native-webrtc';
import type { PeerState } from '@/conference/use-conference-native';
import { gridShape, rowsOf } from '@/conference/grid-shape';
import { ParticipantTile } from './participant-tile';

interface VideoGridProps {
  localStream: MediaStream;
  localLabel: string;
  localMuted: boolean;
  localVideoEnabled: boolean;
  peers: Map<string, PeerState>;
  /** Show the `translating…` badge on the local tile. */
  localTranslating?: boolean;
  translatingLabel?: string;
  /** Read after a tile's name: what a tap does. */
  focusLabel: string;
}

const LOCAL = 'local';
const FILL = { flex: 1 } as const;

export function VideoGrid({
  localStream,
  localLabel,
  localMuted,
  localVideoEnabled,
  peers,
  localTranslating = false,
  translatingLabel = '',
  focusLabel,
}: VideoGridProps) {
  const [focused, setFocused] = useState<string | null>(null);
  const toggle = (id: string) => setFocused((current) => (current === id ? null : id));

  const tiles = [
    {
      id: LOCAL,
      node: (fixedAspect: boolean) => (
        <ParticipantTile
          stream={localStream}
          label={localLabel}
          mirror
          muted={localMuted}
          videoEnabled={localVideoEnabled}
          speaking={localTranslating}
          translating={localTranslating}
          translatingLabel={translatingLabel}
          fixedAspect={fixedAspect}
          onPress={() => toggle(LOCAL)}
          focusLabel={focusLabel}
        />
      ),
    },
    ...[...peers.entries()].map(([socketId, peer]) => ({
      id: socketId,
      node: (fixedAspect: boolean) => (
        <ParticipantTile
          stream={peer.stream}
          label={peer.displayName}
          muted={peer.muted}
          videoEnabled={peer.videoEnabled}
          speaking={Boolean(peer.subtitle)}
          fixedAspect={fixedAspect}
          onPress={() => toggle(socketId)}
          focusLabel={focusLabel}
        />
      ),
    })),
  ];

  // A focused peer who has left releases the focus.
  const focus = tiles.find((tile) => tile.id === focused);
  if (focus) return <View className="flex-1 p-2">{focus.node(false)}</View>;

  const shape = gridShape(tiles.length);
  const rows = rowsOf(tiles, shape.columns);
  const grid = rows.map((row) => (
    <View key={row[0]?.id} className={shape.scrolls ? 'flex-row gap-2' : 'flex-1 flex-row gap-2'}>
      {row.map((tile) => (
        <View key={tile.id} style={FILL}>
          {tile.node(shape.scrolls)}
        </View>
      ))}
      {/* A short last row keeps its tiles the width of the others. */}
      {row.length < shape.columns ? <View style={FILL} /> : null}
    </View>
  ));

  return shape.scrolls ? (
    <ScrollView contentContainerClassName="gap-2 p-2">{grid}</ScrollView>
  ) : (
    <View className="flex-1 gap-2 p-2">{grid}</View>
  );
}
