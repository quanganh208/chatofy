/**
 * Where Leave and an owner-ended meeting land — web's end screen: the heading with
 * Back to lobby beside it, the summary (how long it ran, who was in it, in which
 * languages) as hairline rows, then the room's minutes — generated on demand, one
 * stored copy per room that any participant may (re)generate in the interface
 * language — with Copy and Share once they exist.
 *
 * Back to lobby is the screen's one accent; Generate is outlined (`emphasis="quiet"`).
 * Loading, a room the reader was not in, and a failed read are one plain line and the
 * way out. The reader's own generation ends inline in the panel (web: a toast).
 */

import { useEffect } from 'react';
import { ScrollView, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  meetingDuration,
  meetingLanguages,
  meetingParticipants,
  type MessageKey,
} from '@chatofy/i18n';
import {
  conferenceDurationMinutes,
  type ConferenceDetailResponse,
  type LanguageCode,
} from '@chatofy/types';
import { conferenceRoomIdSchema } from '@chatofy/types/events';
import { MinutesPanel } from '@/components/minutes/minutes-panel';
import { Text } from '@/components/ui/text';
import { forgetActiveCall } from '@/conference/active-call';
import { useConferenceEnd } from '@/conference/use-conference-end';
import { useLocale, useT } from '@/i18n/locale-provider';
import { PrimaryButton } from '@/ui/components/primary-button';

const FILL = { flex: 1 } as const;

export default function ConferenceEndedScreen() {
  const params = useLocalSearchParams<{ roomId?: string }>();
  const roomId = typeof params.roomId === 'string' ? params.roomId : '';

  // A meeting is over once this screen is up: nothing should bounce the reader back
  // into it from the lobby, however they arrived here.
  useEffect(() => forgetActiveCall(roomId), [roomId]);

  // Only a server-minted cuid can name a room, so anything else is answered without
  // a request — the same rule the room screen applies.
  if (!conferenceRoomIdSchema.safeParse(roomId).success) {
    return <EndNotice messageKey="common.conference.endedNotFound" />;
  }
  return <EndScreen roomId={roomId} />;
}

function EndScreen({ roomId }: { roomId: string }) {
  const t = useT();
  const { locale } = useLocale();
  const end = useConferenceEnd(roomId);

  if (end.load === 'loading') return <EndNotice messageKey="common.conference.endedLoading" />;
  if (end.load === 'not-found') return <EndNotice messageKey="common.conference.endedNotFound" />;
  if (end.load === 'failed' || !end.conference) {
    return <EndNotice messageKey="common.conference.endedLoadFailed" />;
  }

  return (
    <View className="flex-1 bg-background">
      <SafeAreaView style={FILL}>
        <ScrollView contentContainerClassName="gap-8 px-4 pb-8 pt-6">
          <View className="flex-row flex-wrap items-center justify-between gap-4">
            <Text accessibilityRole="header" className="text-xl font-semibold">
              {t('common.conference.endedTitle')}
            </Text>
            <BackToLobby />
          </View>
          <Summary conference={end.conference} />
          <View className="gap-4">
            <Text accessibilityRole="header" className="text-lg font-semibold">
              {t('common.minutes.title')}
            </Text>
            <MinutesPanel
              minutes={end.minutes}
              generating={end.generating}
              // A stored `failed` record is the last pass throwing, as much as a
              // request that failed just now.
              failed={end.generateFailed || end.minutes?.status === 'failed'}
              canGenerate={end.conference._count.turns > 0}
              onGenerate={() => void end.generate(locale as LanguageCode)}
              emptyText={t('web.translate.minutesEmpty')}
              generatingText={t('web.translate.minutesGenerating')}
              title={t('common.minutes.title')}
              emphasis="quiet"
            />
          </View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

/** One line and the way out — loading, a room the reader was not in, a failed read. */
function EndNotice({ messageKey }: { messageKey: MessageKey }) {
  const t = useT();
  return (
    <View className="flex-1 bg-background">
      <SafeAreaView style={FILL}>
        <View className="flex-1 items-center justify-center gap-4 px-6">
          <Text className="text-center text-base" accessibilityLiveRegion="polite">
            {t(messageKey)}
          </Text>
          <BackToLobby />
        </View>
      </SafeAreaView>
    </View>
  );
}

function BackToLobby() {
  const t = useT();
  const router = useRouter();
  // Back to the lobby already under this screen, not a second copy of it.
  return (
    <PrimaryButton
      label={t('common.conference.backToLobby')}
      onPress={() => router.dismissTo('/conference')}
    />
  );
}

/** Readouts only, so not a card: three label–value rows divided by hairlines. */
function Summary({ conference }: { conference: ConferenceDetailResponse }) {
  const t = useT();
  const rows: [string, string][] = [
    [
      t('common.conference.summaryDuration'),
      meetingDuration(t, conferenceDurationMinutes(conference)),
    ],
    [
      t('common.conference.participants'),
      meetingParticipants(
        t,
        conference.participants.map((p) => p.displayName),
      ),
    ],
    [
      t('common.conference.summaryLanguages'),
      meetingLanguages(
        t,
        conference.participants.map((p) => p.sourceLanguage),
      ),
    ],
  ];
  return (
    <View className="border-t border-border">
      {rows.map(([label, value]) => (
        <View
          key={label}
          className="flex-row items-baseline justify-between gap-6 border-b border-border py-3"
        >
          <Text className="shrink-0 text-base text-muted-foreground">{label}</Text>
          <Text className="flex-1 text-right text-base">{value}</Text>
        </View>
      ))}
    </View>
  );
}
