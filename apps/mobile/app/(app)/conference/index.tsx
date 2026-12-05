/**
 * The meetings lobby — web's `/conference`: start a new meeting, or join one by its
 * code, link or QR code. Neither asks for a name or a language: those are chosen on
 * the room's pre-join screen, prefilled from the account, so the link anyone shares
 * is the room and nothing else. No room id is ever minted here — the conference
 * socket only admits ids the API created.
 *
 * The two parts are a segmented choice at the top (web: two buttons and a dialog);
 * each ends in its own action, the screen's one accent. Under them, who you join as.
 *
 * Two ways in that skip the choice, as on web: a link naming the room as `?room=`
 * opens that room, and a call left without pressing Leave is reopened at its
 * pre-join screen, one Join now away.
 */

import { useCallback, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LobbyCreatePanel, LobbyJoinPanel } from '@/components/conference/lobby-panels';
import { QrScanner } from '@/components/conference/qr-scanner';
import { Text } from '@/components/ui/text';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { activeCall } from '@/conference/active-call';
import { CreateConferenceRoomError, createConferenceRoom } from '@/conference/conference-rooms-api';
import { parseRoomInput } from '@/conference/parse-room-input';
import { useT } from '@/i18n/locale-provider';
import { selectionTick } from '@/native/optional-native';
import { useAuth } from '@/providers/auth-provider';

const FILL = { flex: 1 } as const;

type LobbyPart = 'new' | 'join';

export default function ConferenceLobbyScreen() {
  const t = useT();
  const router = useRouter();
  const { session } = useAuth();
  const { room: sharedRoom } = useLocalSearchParams<{ room?: string }>();
  const accountName = session?.user.name?.trim() || null;

  const [part, setPart] = useState<LobbyPart>('new');
  const [code, setCode] = useState('');
  const [creating, setCreating] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [lobbyError, setLobbyError] = useState<string | undefined>(undefined);

  const openRoom = useCallback(
    (room: string) =>
      router.push({ pathname: '/(app)/conference/[roomId]', params: { roomId: room } }),
    [router],
  );

  // A shared `?room=` link goes straight to its room; otherwise, back to a call left
  // without pressing Leave. Each time the lobby comes to the front.
  useFocusEffect(
    useCallback(() => {
      const shared = parseRoomInput(typeof sharedRoom === 'string' ? sharedRoom : '');
      if (shared) {
        router.setParams({ room: undefined });
        openRoom(shared);
        return;
      }
      const active = activeCall();
      if (active) openRoom(active);
    }, [sharedRoom, router, openRoom]),
  );

  const onCreate = useCallback(async () => {
    if (creating) return;
    setCreating(true);
    setLobbyError(undefined);
    try {
      openRoom(await createConferenceRoom());
    } catch (err) {
      const notAuthenticated =
        err instanceof CreateConferenceRoomError && err.kind === 'not-authenticated';
      setLobbyError(
        notAuthenticated
          ? t('mobile.conference.notAuthenticated')
          : t('web.conference.createFailedToast'),
      );
    } finally {
      setCreating(false);
    }
  }, [creating, openRoom, t]);

  const onJoin = useCallback(() => {
    const room = parseRoomInput(code);
    if (!room) {
      setLobbyError(t('web.conference.codeInvalid'));
      return;
    }
    setLobbyError(undefined);
    openRoom(room);
  }, [code, openRoom, t]);

  return (
    <View className="flex-1 bg-background">
      <SafeAreaView edges={['top', 'left', 'right']} style={FILL}>
        <ScrollView
          contentContainerClassName="gap-6 px-4 pb-8 pt-4"
          keyboardShouldPersistTaps="handled"
        >
          <View className="gap-1">
            <Text accessibilityRole="header" className="text-xl font-semibold">
              {t('web.conference.lobbyHeading')}
            </Text>
            <Text className="text-base text-prose">{t('web.conference.landingLead')}</Text>
          </View>

          <ToggleGroup
            type="single"
            value={part}
            accessibilityLabel={t('web.conference.lobbyHeading')}
            onValueChange={(value) => {
              if ((value === 'new' || value === 'join') && value !== part) {
                selectionTick();
                setPart(value);
                setLobbyError(undefined);
              }
            }}
          >
            <ToggleGroupItem value="new" accessibilityLabel={t('web.conference.newMeeting')}>
              <Text>{t('web.conference.newMeeting')}</Text>
            </ToggleGroupItem>
            <ToggleGroupItem value="join" accessibilityLabel={t('web.conference.joinWithCode')}>
              <Text>{t('web.conference.joinWithCode')}</Text>
            </ToggleGroupItem>
          </ToggleGroup>

          {part === 'new' ? (
            <LobbyCreatePanel
              t={t}
              error={lobbyError}
              creating={creating}
              onCreate={() => void onCreate()}
            />
          ) : (
            <LobbyJoinPanel
              t={t}
              error={lobbyError}
              code={code}
              onCode={(text) => {
                setCode(text);
                setLobbyError(undefined);
              }}
              // Not while a meeting is being created: that one is about to open.
              disabled={creating}
              onJoin={onJoin}
              onScan={() => setScanning(true)}
            />
          )}

          {accountName ? (
            <Text className="border-t border-border pt-4 text-sm text-muted-foreground">
              {t('web.conference.joiningAs', { name: accountName })}
            </Text>
          ) : null}
        </ScrollView>
      </SafeAreaView>

      <QrScanner
        visible={scanning}
        onClose={() => setScanning(false)}
        onRoom={(room) => {
          setScanning(false);
          openRoom(room);
        }}
      />
    </View>
  );
}
