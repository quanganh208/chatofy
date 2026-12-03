/**
 * A call, laid out like a video-call app: the room's code and a way to invite at the
 * top, everyone's video filling the screen, captions in the reader's language under
 * it, and the controls in thumb reach. Reads the room, name, language and voice from
 * the route, drives `useConferenceNative`, and renders the call's states: connecting,
 * waiting alone, in the call, reconnecting, and the dead ends (refused, not found,
 * ended, disconnected), each of which leads back to the lobby.
 *
 * The tab bar hides and the screen stays awake while the room is open. The language
 * spoken is fixed at join (the hook has no mid-call setter), so it is a readout here.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Share, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Share2, VideoOff } from 'lucide-react-native';
import { CaptionBand } from '@/components/conference/caption-band';
import { HeaderAction } from '@/components/ui/header-action';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { WEB_BASE_URL } from '@/config/web-base-url';
import { useImmersiveChrome } from '@/navigation/use-immersive-chrome';
import { setKeepAwake } from '@/native/optional-native';
import { useAuth } from '@/providers/auth-provider';
import { languageNameKey } from '@/translate/status-text';
import { PrimaryButton } from '@/ui/components/primary-button';

import { toLanguageCode } from '@chatofy/types/domain';
import { useConferenceNative, type PeerState } from '@/conference/use-conference-native';
import { VideoGrid } from '@/components/conference/video-grid';
import { CallControlBar } from '@/components/conference/call-control-bar';
import { ParticipantSheet } from '@/components/conference/participant-sheet';
import { TranscriptSheet, type TranscriptEntry } from '@/components/conference/transcript-sheet';
import { ChatPanel } from '@/components/conference/chat-panel';
import type { SourceLanguage } from '@/components/conference/language-picker';
import { getConferenceToken } from '@/conference/conference-token';
import { parseVoiceGenderParam } from '@/conference/conference-voice-param';
import { useHoldAccountPreferences } from '@/preferences/use-hold-account-preferences';
import { useTranslateSettings } from '@/translate/use-translate-settings';
import {
  startMeetingForegroundService,
  stopMeetingForegroundService,
} from '../../../modules/meeting-foreground-service';

import { useT } from '@/i18n/locale-provider';

const FILL = { flex: 1 } as const;

/** Per-speaker accumulation state: the open entry and its turn, or null once it closes. */
type OpenEntries = Map<string, { id: string; turnId: string | undefined } | null>;

/**
 * Fold the peers' transient subtitles into an accumulating transcript.
 *
 * The hook replaces a turn's subtitle with each cumulative frame and clears it a
 * moment after the turn closes, so the only durable record is what the call view
 * captures as it sees each value. Frames of the same turn update the SAME entry
 * in place — one utterance is one line. A different turn id, or a cleared
 * caption, closes the entry, so the speaker's next turn starts a fresh line.
 */
function foldTranscript(
  peers: Map<string, PeerState>,
  prev: TranscriptEntry[],
  open: OpenEntries,
  seq: { n: number },
): { entries: TranscriptEntry[]; changed: boolean } {
  let changed = false;
  let next = prev;
  for (const [socketId, peer] of peers) {
    const text = peer.subtitle;
    const turnId = peer.subtitleTurnId;
    const current = open.get(socketId) ?? null;

    if (!text) {
      // Caption cleared → close the open entry so the next turn gets a new line.
      if (current !== null) open.set(socketId, null);
      continue;
    }

    if (current === null || current.turnId !== turnId) {
      // New turn for this speaker → append a fresh entry.
      const id = `${socketId}:${seq.n++}`;
      open.set(socketId, { id, turnId });
      next = next === prev ? [...prev] : next;
      next.push({ id, speaker: peer.displayName, text });
      changed = true;
    } else {
      // Same turn continuing → replace the open entry's text in place.
      const idx = next.findIndex((e) => e.id === current.id);
      if (idx >= 0 && next[idx].text !== text) {
        next = next === prev ? [...prev] : next;
        next[idx] = { ...next[idx], text, speaker: peer.displayName };
        changed = true;
      }
    }
  }
  return { entries: next, changed };
}

export default function ConferenceCallScreen() {
  const t = useT();
  const { session } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{
    roomId: string;
    displayName?: string;
    lang?: string;
    voice?: string;
    /** `off` when the lobby turned the microphone or the camera off before joining. */
    mic?: string;
    cam?: string;
  }>();
  // The hook refuses an id that is not one `POST /conference` minted.
  const roomId = typeof params.roomId === 'string' ? params.roomId : '';
  const displayName =
    typeof params.displayName === 'string' && params.displayName.length > 0
      ? params.displayName
      : session?.user.name?.trim() || session?.user.email || 'Chatofy';
  const initialLang: SourceLanguage =
    toLanguageCode(typeof params.lang === 'string' ? params.lang : '') ?? 'vi';
  // Chosen in the lobby; the speaker leg is built with it at join.
  const voiceGender = parseVoiceGenderParam(params.voice);

  const [sheetVisible, setSheetVisible] = useState(false);
  const [transcriptVisible, setTranscriptVisible] = useState(false);
  const [chatVisible, setChatVisible] = useState(false);
  // Fixed at join: the hook reads it once.
  const [sourceLanguage] = useState<SourceLanguage>(initialLang);
  const [transcript, setTranscript] = useState<TranscriptEntry[]>([]);
  const joinedRef = useRef(false);
  // Per-speaker open-entry id (null = closed), so partials of one turn collapse
  // to a single transcript line and a cleared caption starts the next line fresh.
  const openEntriesRef = useRef<OpenEntries>(new Map());
  // Monotonic counter for stable transcript entry ids.
  const seqRef = useRef({ n: 0 });

  // The translation recorder opens with the processing chosen in Settings, read
  // when it opens rather than at render, so a reconnect opens it the same way.
  const { settings: translateSettings } = useTranslateSettings();
  // The room's voice and language stay as joined until the call ends.
  useHoldAccountPreferences(true);
  const micProcessingRef = useRef(translateSettings.micProcessing);
  useEffect(() => {
    micProcessingRef.current = translateSettings.micProcessing;
  }, [translateSettings.micProcessing]);
  const readMicProcessing = useCallback(() => micProcessingRef.current, []);

  const conference = useConferenceNative(roomId, {
    displayName,
    sourceLanguage,
    voiceGender,
    getToken: getConferenceToken,
    micProcessing: readMicProcessing,
    startMuted: params.mic === 'off',
    startCameraOff: params.cam === 'off',
  });

  const {
    status,
    errorReason,
    localStream,
    peers,
    localMuted,
    localVideoEnabled,
    localTranslating,
    translationEnded,
    reconnectAttempt,
    reconnectCap,
    mySocketId,
    messages,
    chatNotice,
    join,
    leave,
    toggleMute,
    toggleVideo,
    sendChat,
  } = conference;

  // Join once on mount. leave() runs on unmount via the cleanup below.
  useEffect(() => {
    if (joinedRef.current) return;
    joinedRef.current = true;
    void join();
    return () => {
      leave();
    };
    // join/leave are stable useCallbacks; intentionally run once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Accumulate the transcript from each peer's current subtitle as it changes.
  useEffect(() => {
    const { entries, changed } = foldTranscript(
      peers,
      transcript,
      openEntriesRef.current,
      seqRef.current,
    );
    if (changed) setTranscript(entries);
    // transcript is read via closure and must not retrigger this effect on its own
    // set — only a peers change should fold again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [peers]);

  // The room has the whole screen, and the phone must not sleep mid-sentence.
  useImmersiveChrome('conference', true);
  useEffect(() => {
    setKeepAwake(true);
    return () => setKeepAwake(false);
  }, []);

  // While a call is live, a foreground service keeps the microphone open in the
  // background (Android silences a backgrounded app's recordings otherwise). It
  // covers a reconnect too, so a network blip in the background does not cut it.
  const callLive = status === 'in-call' || status === 'reconnecting';
  useEffect(() => {
    if (!callLive) return;
    startMeetingForegroundService(
      t('mobile.conference.ongoingTitle'),
      t('mobile.conference.ongoingBody'),
    );
    return stopMeetingForegroundService;
    // `t` because the notification is worded in the interface language.
  }, [callLive, t]);

  // A dead end (refused, not found, disconnected) goes back to the lobby.
  const onBackToLobby = useCallback(() => {
    leave();
    router.back();
  }, [leave, router]);

  // Leaving a call, or the owner ending it, lands on the end screen: the
  // meeting's summary and its minutes. `replace`, so Back does not re-enter it.
  const showEndScreen = useCallback(() => {
    router.replace({ pathname: '/conference/ended', params: { roomId } });
  }, [router, roomId]);

  const onLeave = useCallback(() => {
    leave();
    showEndScreen();
  }, [leave, showEndScreen]);

  // Only someone who was IN the call: `room-ended` also answers a join to a room
  // that had already ended, and that visitor keeps the "meeting ended" notice.
  const wasInCallRef = useRef(false);
  useEffect(() => {
    if (status === 'in-call') wasInCallRef.current = true;
  }, [status]);
  useEffect(() => {
    if (errorReason === 'room-ended' && wasInCallRef.current) showEndScreen();
  }, [errorReason, showEndScreen]);

  const banner = useMemo(() => {
    if (status === 'connecting') return t('common.conference.connecting');
    if (status === 'reconnecting')
      return t('common.conference.reconnecting', { attempt: reconnectAttempt, cap: reconnectCap });
    if (status === 'in-call' && peers.size === 0) return t('common.conference.waiting');
    if (errorReason === 'audio-only') return t('common.conference.permissionDeniedAudioOnly');
    return undefined;
  }, [status, reconnectAttempt, reconnectCap, peers.size, errorReason, t]);

  // ─── Error / disconnected dead-ends ───────────────────────────────────────────
  if (status === 'error' || status === 'disconnected') {
    const title =
      errorReason === 'permission-denied'
        ? t('common.conference.permissionDenied')
        : errorReason === 'not-authenticated'
          ? t('mobile.conference.notAuthenticated')
          : errorReason === 'room-not-found'
            ? t('common.conference.roomNotFound')
            : errorReason === 'room-ended'
              ? t('common.conference.roomEnded')
              : status === 'disconnected'
                ? t('common.conference.disconnected')
                : t('common.conference.errorGeneric');
    const hint =
      errorReason === 'permission-denied'
        ? t('mobile.conference.permissionDeniedHint')
        : errorReason === 'room-not-found'
          ? t('web.conference.roomGoneHint')
          : status === 'disconnected'
            ? t('common.conference.disconnectedHint')
            : undefined;

    return (
      <View className="flex-1 bg-background">
        <SafeAreaView style={FILL}>
          <View className="flex-1 items-center justify-center gap-4 px-6">
            <Icon as={VideoOff} size={32} className="text-muted-foreground" />
            <Text accessibilityRole="header" className="text-center text-lg font-semibold">
              {title}
            </Text>
            {hint ? <Text className="text-center text-base text-prose">{hint}</Text> : null}
            <View className="w-full pt-2">
              <PrimaryButton label={t('common.conference.backToLobby')} onPress={onBackToLobby} />
            </View>
          </View>
        </SafeAreaView>
      </View>
    );
  }

  const shareInvite = () => {
    void Share.share({ message: `${WEB_BASE_URL}/conference/${roomId}` }).catch(() => undefined);
  };

  return (
    <View className="flex-1 bg-background">
      <SafeAreaView style={FILL}>
        {/* The room: its code, the language this person speaks, and a way to invite. */}
        <View className="flex-row items-center gap-2 border-b border-border px-4 py-2">
          <View className="flex-1 gap-1">
            <Text className="text-xs font-semibold uppercase text-muted-foreground">
              {t('web.conference.meetingCode')}
            </Text>
            <Text className="text-sm font-medium" numberOfLines={1} selectable>
              {roomId}
            </Text>
          </View>
          <View className="rounded-full border border-border px-2 py-1">
            <Text className="text-xs font-medium text-prose">
              {t(languageNameKey(sourceLanguage))}
            </Text>
          </View>
          <HeaderAction
            icon={Share2}
            label={t('mobile.conference.shareInvite')}
            onPress={shareInvite}
          />
        </View>

        {banner ? (
          <Text
            className="px-4 py-2 text-center text-sm text-prose"
            accessibilityLiveRegion="polite"
          >
            {banner}
          </Text>
        ) : null}
        {/* Translation ended for good: a readout; the call goes on untranslated. */}
        {translationEnded ? (
          <Text
            className="px-4 py-2 text-center text-sm text-prose"
            accessibilityLiveRegion="polite"
          >
            {t(
              translationEnded === 'credits_exhausted'
                ? 'common.conference.translationEndedNoCredits'
                : 'common.conference.translationEnded',
            )}
          </Text>
        ) : null}

        {localStream ? (
          <VideoGrid
            localStream={localStream}
            localLabel={`${displayName} · ${t('common.conference.you')}`}
            localMuted={localMuted}
            localVideoEnabled={localVideoEnabled}
            localTranslating={localTranslating}
            translatingLabel={t('common.conference.translating')}
            peers={peers}
            focusLabel={t('mobile.conference.tapToFocus')}
          />
        ) : (
          <View className="flex-1 items-center justify-center gap-2">
            <ActivityIndicator className="text-muted-foreground" />
            <Text className="text-base text-prose">{t('common.conference.connecting')}</Text>
          </View>
        )}

        <CaptionBand peers={peers} />

        <CallControlBar
          t={t}
          muted={localMuted}
          videoEnabled={localVideoEnabled}
          participantCount={peers.size + 1}
          onToggleMute={toggleMute}
          onToggleVideo={toggleVideo}
          onShowChat={() => setChatVisible(true)}
          onShowTranscript={() => setTranscriptVisible(true)}
          onShowParticipants={() => setSheetVisible(true)}
          onLeave={onLeave}
        />
      </SafeAreaView>

      <ParticipantSheet
        t={t}
        visible={sheetVisible}
        localLabel={displayName}
        localMuted={localMuted}
        localVideoEnabled={localVideoEnabled}
        peers={peers}
        onClose={() => setSheetVisible(false)}
      />
      <TranscriptSheet
        t={t}
        visible={transcriptVisible}
        entries={transcript}
        onClose={() => setTranscriptVisible(false)}
      />
      <ChatPanel
        t={t}
        visible={chatVisible}
        messages={messages}
        mySocketId={mySocketId}
        onSend={sendChat}
        notice={chatNotice}
        onClose={() => setChatVisible(false)}
      />
    </View>
  );
}
