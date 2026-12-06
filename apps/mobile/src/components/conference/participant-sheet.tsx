/**
 * Everyone in the call, as a sheet — web's roster: the heading with the count, the
 * reader first marked "(You)" with the language they speak, then each peer. Each row
 * has the initials disc the tile shows with no picture, so a person looks the same in
 * both places, then the state of their microphone and camera.
 *
 * The state glyphs are NAMED ("Microphone muted"), not decorative: a glyph alone tells
 * a screen-reader user nothing about who can be heard. A muted microphone is drawn in
 * the `live` colour so it is found at a glance in a long list. A readout only.
 */

import { View } from 'react-native';
import { Mic, MicOff, Video, VideoOff } from 'lucide-react-native';
import type { Translate } from '@chatofy/i18n';
import type { LanguageCode } from '@chatofy/types';
import { initials } from '@/conference/initials';
import type { PeerState } from '@/conference/use-conference-native';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { languageNameKey } from '@/translate/status-text';
import { BottomSheet } from '@/ui/components/bottom-sheet';

interface ParticipantSheetProps {
  t: Translate;
  visible: boolean;
  selfName: string;
  selfLanguage: LanguageCode;
  localMuted: boolean;
  localVideoEnabled: boolean;
  peers: Map<string, PeerState>;
  onClose: () => void;
}

export function ParticipantSheet({
  t,
  visible,
  selfName,
  selfLanguage,
  localMuted,
  localVideoEnabled,
  peers,
  onClose,
}: ParticipantSheetProps) {
  const count = peers.size + 1;
  return (
    <BottomSheet
      visible={visible}
      title={`${t('common.conference.rosterTitle')} ${count}`}
      closeLabel={t('common.conference.hideRoster')}
      onClose={onClose}
    >
      <Row
        t={t}
        name={selfName}
        badge={t('common.conference.you')}
        language={t(languageNameKey(selfLanguage))}
        muted={localMuted}
        videoEnabled={localVideoEnabled}
      />
      {[...peers.entries()].map(([socketId, peer]) => (
        <Row
          key={socketId}
          t={t}
          name={peer.displayName}
          muted={peer.muted}
          videoEnabled={peer.videoEnabled}
        />
      ))}
    </BottomSheet>
  );
}

function Row({
  t,
  name,
  badge,
  language,
  muted,
  videoEnabled,
}: {
  t: Translate;
  name: string;
  badge?: string;
  language?: string;
  muted: boolean;
  videoEnabled: boolean;
}) {
  return (
    <View className="min-h-14 flex-row items-center gap-4 border-b border-border py-2">
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        className="h-10 w-10 items-center justify-center rounded-full bg-muted"
      >
        <Text className="text-sm font-semibold">{initials(name) || '?'}</Text>
      </View>
      <View className="flex-1 gap-1">
        <View className="flex-row items-baseline gap-1">
          <Text className="shrink text-base" numberOfLines={1}>
            {name}
          </Text>
          {badge ? <Text className="text-sm text-muted-foreground">({badge})</Text> : null}
        </View>
        {language ? (
          <Text className="text-sm text-muted-foreground" numberOfLines={1}>
            {language}
          </Text>
        ) : null}
      </View>
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={muted ? t('web.conference.micOff') : t('web.conference.micOn')}
      >
        <Icon
          as={muted ? MicOff : Mic}
          size={18}
          className={muted ? 'text-live' : 'text-muted-foreground'}
        />
      </View>
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={videoEnabled ? t('web.conference.camOn') : t('web.conference.camOff')}
      >
        <Icon as={videoEnabled ? Video : VideoOff} size={18} className="text-muted-foreground" />
      </View>
    </View>
  );
}
