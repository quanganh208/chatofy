/**
 * Where Leave and an owner-ended meeting land: how long it ran, who was in it and in
 * which languages, then the room's minutes — generated on demand, one stored copy per
 * room that any participant may (re)generate, written in the interface language —
 * with Copy and Share once they exist.
 *
 * Generate is the screen's one accent while there are no minutes (the minutes panel
 * decides); Back to the lobby is outlined. The summary is a hairline box on the page
 * ground, not a card, and the minutes read under it.
 */

import { ActivityIndicator, ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useLocalSearchParams } from 'expo-router';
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
import { MinutesPanel } from '@/components/minutes/minutes-panel';
import { Text } from '@/components/ui/text';
import { useConferenceEnd } from '@/conference/use-conference-end';
import { useLocale, useT } from '@/i18n/locale-provider';
import { GhostButton } from '@/ui/components/ghost-button';
import { InlineNotice } from '@/ui/components/inline-notice';

const FILL = { flex: 1 } as const;

export default function ConferenceEndedScreen() {
  const t = useT();
  const { locale } = useLocale();
  const params = useLocalSearchParams<{ roomId?: string }>();
  const roomId = typeof params.roomId === 'string' ? params.roomId : '';
  const end = useConferenceEnd(roomId);

  return (
    <View className="flex-1 bg-background">
      <SafeAreaView style={FILL}>
        <ScrollView contentContainerClassName="gap-6 px-4 pb-8 pt-6">
          <Text accessibilityRole="header" className="text-xl font-semibold">
            {t('common.conference.endedTitle')}
          </Text>
          {end.load === 'loading' ? (
            <View className="flex-row items-center gap-2">
              <ActivityIndicator className="text-muted-foreground" />
              <Text className="text-base text-prose">{t('common.conference.endedLoading')}</Text>
            </View>
          ) : end.load === 'not-found' ? (
            <Notice messageKey="common.conference.endedNotFound" />
          ) : end.load === 'failed' || !end.conference ? (
            <Notice messageKey="common.conference.endedLoadFailed" />
          ) : (
            <>
              <Summary conference={end.conference} />
              <View className="gap-4 border-t border-border pt-6">
                <Text accessibilityRole="header" className="text-lg font-semibold">
                  {t('common.minutes.title')}
                </Text>
                <MinutesPanel
                  minutes={end.minutes}
                  generating={end.generating}
                  failed={end.generateFailed || end.minutes?.status === 'failed'}
                  canGenerate={end.conference._count.turns > 0}
                  onGenerate={() => void end.generate(locale as LanguageCode)}
                  emptyText={t('mobile.conference.minutesEmpty')}
                  generatingText={t('mobile.conference.minutesGenerating')}
                  title={t('common.minutes.title')}
                />
              </View>
            </>
          )}
          <BackToLobby />
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

function Notice({ messageKey }: { messageKey: MessageKey }) {
  const t = useT();
  return <InlineNotice tone="error" message={t(messageKey)} />;
}

function BackToLobby() {
  const t = useT();
  const router = useRouter();
  // Back to the lobby already under this screen, not a second copy of it.
  return (
    <GhostButton
      label={t('common.conference.backToLobby')}
      onPress={() => router.dismissTo('/conference')}
    />
  );
}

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
    <View className="rounded-lg border border-border">
      {rows.map(([label, value], index) => (
        <View
          key={label}
          className={
            index < rows.length - 1 ? 'gap-1 border-b border-border px-4 py-2' : 'gap-1 px-4 py-2'
          }
        >
          <Text className="text-sm text-muted-foreground">{label}</Text>
          <Text className="text-base">{value}</Text>
        </View>
      ))}
    </View>
  );
}
