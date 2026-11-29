/**
 * The meetings lobby, in two parts chosen at the top: start a new meeting, or join
 * one by its code, link or QR code. What both need sits between the choice and the
 * action: how you look and sound (the preview with its microphone and camera
 * switches), your name, the language you will speak and the voice others hear you
 * in. Each part ends in its own action — the screen's one accent — and opens
 * `[roomId]`, which runs the call.
 *
 * The call reads all of this once, at join. The camera preview is released while the
 * camera is switched off, and while the scanner or the call holds the camera.
 */

import { useCallback, useRef, useState } from 'react';
import { PermissionsAndroid, Platform, ScrollView, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { mediaDevices, type MediaStream } from 'react-native-webrtc';
import { DEFAULT_VOICE_GENDER, type VoiceGender } from '@chatofy/types/domain';
import { LanguagePicker, type SourceLanguage } from '@/components/conference/language-picker';
import { LobbyCreatePanel, LobbyJoinPanel } from '@/components/conference/lobby-panels';
import { LobbyPreview } from '@/components/conference/lobby-preview';
import { QrScanner } from '@/components/conference/qr-scanner';
import { VoiceGenderPicker } from '@/components/conference/voice-gender-picker';
import { Text } from '@/components/ui/text';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { CreateConferenceRoomError, createConferenceRoom } from '@/conference/conference-rooms-api';
import { parseRoomInput } from '@/conference/parse-room-input';
import { useLocale, useT } from '@/i18n/locale-provider';
import { selectionTick } from '@/native/optional-native';
import { useAuth } from '@/providers/auth-provider';
import { TextField } from '@/ui/components/text-field';

const FILL = { flex: 1 } as const;

type LobbyPart = 'new' | 'join';

/** The interface language when it is one a meeting can be spoken in, else Vietnamese. */
function defaultSpoken(locale: string): SourceLanguage {
  return locale === 'en' || locale === 'zh' ? locale : 'vi';
}

export default function ConferenceLobbyScreen() {
  const t = useT();
  const { locale } = useLocale();
  const router = useRouter();
  const { session } = useAuth();

  const [part, setPart] = useState<LobbyPart>('new');
  // Prefilled from the account; editable for this one call.
  const [displayName, setDisplayName] = useState(session?.user.name ?? '');
  const [code, setCode] = useState('');
  const [sourceLanguage, setSourceLanguage] = useState<SourceLanguage>(() => defaultSpoken(locale));
  const [voiceGender, setVoiceGender] = useState<VoiceGender>(DEFAULT_VOICE_GENDER);
  const [micOn, setMicOn] = useState(true);
  const [cameraOn, setCameraOn] = useState(true);
  const [preview, setPreview] = useState<MediaStream | null>(null);
  const [creating, setCreating] = useState(false);
  const [scanning, setScanning] = useState(false);
  // Set as a room opens, so the render that closes the scanner on a scan cannot take
  // the camera back while the call is opening its own.
  const [leaving, setLeaving] = useState(false);
  const [lobbyError, setLobbyError] = useState<string | undefined>(undefined);
  const previewRef = useRef<MediaStream | null>(null);

  // A local camera preview, so the reader sees themselves before joining. Held only
  // while the lobby is in front, the camera is switched on and the scanner is shut: the
  // scanner and the call each open a camera of their own, and a phone will not reliably
  // run two at once. Coming back to the lobby takes the preview again.
  const releasePreview = useCallback(() => {
    previewRef.current?.getTracks().forEach((track) => track.stop());
    previewRef.current = null;
    setPreview(null);
  }, []);
  // Cleared on blur, once the room is in front, so the lobby takes the preview again on return.
  useFocusEffect(useCallback(() => () => setLeaving(false), []));
  useFocusEffect(
    useCallback(() => {
      if (scanning || leaving || !cameraOn) return;
      let cancelled = false;
      void (async () => {
        if (Platform.OS === 'android') {
          await PermissionsAndroid.requestMultiple([
            PermissionsAndroid.PERMISSIONS.CAMERA,
            PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
          ]);
        }
        try {
          const stream = (await mediaDevices.getUserMedia({
            video: true,
            audio: false,
          })) as MediaStream;
          if (cancelled) {
            stream.getTracks().forEach((track) => track.stop());
            return;
          }
          previewRef.current = stream;
          setPreview(stream);
        } catch {
          // The preview is optional; the call asks for media again and handles a refusal.
        }
      })();
      return () => {
        cancelled = true;
        releasePreview();
      };
    }, [scanning, leaving, cameraOn, releasePreview]),
  );

  const openRoom = useCallback(
    (room: string) => {
      // Before the push, so the call's camera never waits on the lobby's blur.
      setLeaving(true);
      releasePreview();
      router.push({
        pathname: '/(app)/conference/[roomId]',
        params: {
          roomId: room,
          displayName: displayName.trim(),
          lang: sourceLanguage,
          voice: voiceGender,
          ...(micOn ? {} : { mic: 'off' }),
          ...(cameraOn ? {} : { cam: 'off' }),
        },
      });
    },
    [displayName, sourceLanguage, voiceGender, micOn, cameraOn, router, releasePreview],
  );

  const onCreate = useCallback(async () => {
    if (!displayName.trim() || creating) return;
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
          : t('common.conference.createFailed'),
      );
    } finally {
      setCreating(false);
    }
  }, [displayName, creating, openRoom, t]);

  const onJoin = useCallback(() => {
    const room = parseRoomInput(code);
    if (!room) {
      setLobbyError(t('web.conference.codeInvalid'));
      return;
    }
    setLobbyError(undefined);
    openRoom(room);
  }, [code, openRoom, t]);

  const hasName = displayName.trim().length > 0;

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

          <LobbyPreview
            t={t}
            stream={preview}
            micOn={micOn}
            cameraOn={cameraOn}
            onMic={() => setMicOn((on) => !on)}
            onCamera={() => setCameraOn((on) => !on)}
          />

          <TextField
            label={t('common.conference.yourName')}
            value={displayName}
            onChangeText={setDisplayName}
            placeholder={t('common.conference.yourNamePlaceholder')}
            autoComplete="name"
          />
          <LanguagePicker
            t={t}
            value={sourceLanguage}
            onChange={setSourceLanguage}
            locked={false}
          />
          <VoiceGenderPicker t={t} value={voiceGender} onChange={setVoiceGender} />

          {part === 'new' ? (
            <LobbyCreatePanel
              t={t}
              error={lobbyError}
              creating={creating}
              disabled={!hasName}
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
              disabled={!hasName || creating}
              onJoin={onJoin}
              onScan={() => setScanning(true)}
            />
          )}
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
