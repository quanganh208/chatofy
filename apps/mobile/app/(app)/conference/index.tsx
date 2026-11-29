/**
 * The meetings lobby: who you are, how you see yourself, and three ways into a call —
 * start a new meeting (the screen's one accent), type or paste a code or link, or scan
 * the QR code web shows. Each opens `[roomId]`, which runs the call.
 *
 * The language spoken and the translated voice are chosen here, because the call reads
 * them once, at join. The camera preview is released before the call opens its own.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { PermissionsAndroid, Platform, ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { mediaDevices, RTCView, type MediaStream } from 'react-native-webrtc';
import { QrCode, VideoOff } from 'lucide-react-native';
import { DEFAULT_VOICE_GENDER, type VoiceGender } from '@chatofy/types/domain';
import { LanguagePicker, type SourceLanguage } from '@/components/conference/language-picker';
import { QrScanner } from '@/components/conference/qr-scanner';
import { VoiceGenderPicker } from '@/components/conference/voice-gender-picker';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { CreateConferenceRoomError, createConferenceRoom } from '@/conference/conference-rooms-api';
import { parseRoomInput } from '@/conference/parse-room-input';
import { useLocale, useT } from '@/i18n/locale-provider';
import { useAuth } from '@/providers/auth-provider';
import { GhostButton } from '@/ui/components/ghost-button';
import { InlineNotice } from '@/ui/components/inline-notice';
import { PrimaryButton } from '@/ui/components/primary-button';
import { TextField } from '@/ui/components/text-field';

const FILL = { flex: 1 } as const;
const PREVIEW = { width: '100%', aspectRatio: 4 / 3 } as const;

/** The interface language when it is one a meeting can be spoken in, else Vietnamese. */
function defaultSpoken(locale: string): SourceLanguage {
  return locale === 'en' || locale === 'zh' ? locale : 'vi';
}

export default function ConferenceLobbyScreen() {
  const t = useT();
  const { locale } = useLocale();
  const router = useRouter();
  const { session } = useAuth();

  // Prefilled from the account; editable for this one call.
  const [displayName, setDisplayName] = useState(session?.user.name ?? '');
  const [code, setCode] = useState('');
  const [sourceLanguage, setSourceLanguage] = useState<SourceLanguage>(() => defaultSpoken(locale));
  const [voiceGender, setVoiceGender] = useState<VoiceGender>(DEFAULT_VOICE_GENDER);
  const [preview, setPreview] = useState<MediaStream | null>(null);
  const [creating, setCreating] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [lobbyError, setLobbyError] = useState<string | undefined>(undefined);
  const previewRef = useRef<MediaStream | null>(null);

  // A local camera preview, so the reader sees themselves before joining. It is let go
  // while the QR scanner is open: many Android phones refuse a second camera while the
  // app holds one, and the scanner would stay black.
  useEffect(() => {
    if (scanning) return;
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
      previewRef.current?.getTracks().forEach((track) => track.stop());
      previewRef.current = null;
      setPreview(null);
    };
  }, [scanning]);

  const openRoom = useCallback(
    (room: string) => {
      previewRef.current?.getTracks().forEach((track) => track.stop());
      previewRef.current = null;
      setPreview(null);
      router.push({
        pathname: '/(app)/conference/[roomId]',
        params: {
          roomId: room,
          displayName: displayName.trim(),
          lang: sourceLanguage,
          voice: voiceGender,
        },
      });
    },
    [displayName, sourceLanguage, voiceGender, router],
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
      <SafeAreaView edges={['left', 'right']} style={FILL}>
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

          <View className="overflow-hidden rounded-lg border border-border bg-muted">
            {preview ? (
              <RTCView streamURL={preview.toURL()} style={PREVIEW} objectFit="cover" mirror />
            ) : (
              <View style={PREVIEW} className="items-center justify-center gap-2">
                <Icon as={VideoOff} className="text-muted-foreground" />
                <Text className="text-sm text-muted-foreground">
                  {t('web.conference.noCameraPreview')}
                </Text>
              </View>
            )}
          </View>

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

          {lobbyError ? <InlineNotice tone="error" message={lobbyError} /> : null}

          <PrimaryButton
            label={creating ? t('common.conference.creating') : t('web.conference.newMeeting')}
            busy={creating}
            disabled={!hasName}
            onPress={() => void onCreate()}
          />

          <View className="gap-4 border-t border-border pt-6">
            <Text className="text-md font-semibold">{t('web.conference.joinWithCode')}</Text>
            <TextField
              label={t('web.conference.codeOrLink')}
              value={code}
              onChangeText={(text) => {
                setCode(text);
                setLobbyError(undefined);
              }}
              placeholder={t('web.conference.codeOrLinkPlaceholder')}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="go"
              onSubmitEditing={() => hasName && code.trim() && onJoin()}
            />
            <GhostButton
              label={t('web.conference.joinAction')}
              disabled={!hasName || code.trim().length === 0 || creating}
              onPress={onJoin}
            />
            <View className="flex-row items-center justify-center gap-2">
              <Icon as={QrCode} size={18} className="text-muted-foreground" />
              <GhostButton
                variant="link"
                label={t('mobile.conference.scanQr')}
                disabled={!hasName}
                onPress={() => setScanning(true)}
              />
            </View>
          </View>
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
