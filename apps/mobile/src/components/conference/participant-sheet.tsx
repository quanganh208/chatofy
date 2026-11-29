/**
 * Everyone in the call, as a sheet: the reader first, then each peer, with a muted
 * microphone and a camera that is off shown as crossed-out icons. A readout only.
 */

import { View } from 'react-native';
import { MicOff, VideoOff } from 'lucide-react-native';
import type { Translate } from '@chatofy/i18n';
import type { PeerState } from '@/conference/use-conference-native';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { BottomSheet } from '@/ui/components/bottom-sheet';

interface ParticipantSheetProps {
  t: Translate;
  visible: boolean;
  localLabel: string;
  localMuted: boolean;
  localVideoEnabled: boolean;
  peers: Map<string, PeerState>;
  onClose: () => void;
}

export function ParticipantSheet({
  t,
  visible,
  localLabel,
  localMuted,
  localVideoEnabled,
  peers,
  onClose,
}: ParticipantSheetProps) {
  return (
    <BottomSheet
      visible={visible}
      title={t('common.conference.rosterTitle')}
      closeLabel={t('common.conference.hideRoster')}
      onClose={onClose}
    >
      <Row
        label={`${localLabel} · ${t('common.conference.you')}`}
        muted={localMuted}
        videoEnabled={localVideoEnabled}
      />
      {[...peers.entries()].map(([socketId, peer]) => (
        <Row
          key={socketId}
          label={peer.displayName}
          muted={peer.muted}
          videoEnabled={peer.videoEnabled}
        />
      ))}
    </BottomSheet>
  );
}

function Row({
  label,
  muted,
  videoEnabled,
}: {
  label: string;
  muted: boolean;
  videoEnabled: boolean;
}) {
  return (
    <View className="min-h-14 flex-row items-center gap-4 border-b border-border">
      <View className="h-10 w-10 items-center justify-center rounded-full border border-border bg-muted">
        <Text className="text-base font-semibold">
          {label.trim().charAt(0).toLocaleUpperCase()}
        </Text>
      </View>
      <Text className="flex-1 text-base" numberOfLines={1}>
        {label}
      </Text>
      {muted ? <Icon as={MicOff} size={18} className="text-muted-foreground" /> : null}
      {videoEnabled ? null : <Icon as={VideoOff} size={18} className="text-muted-foreground" />}
    </View>
  );
}
