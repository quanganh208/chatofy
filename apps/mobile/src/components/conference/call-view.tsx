/**
 * A call, once Join now was pressed, laid out like a video-call app: the room's code
 * and the ways to invite at the top, everyone's video filling the screen, captions in
 * the reader's language under it, and the controls in thumb reach. Drives
 * `useConferenceNative` with what the pre-join screen settled on and renders the
 * call's states: connecting, waiting alone, in the call, reconnecting, and the dead
 * ends (refused, not found, ended, disconnected), each of which leads back to the lobby.
 *
 * The tab bar hides and the screen stays awake while the call runs. The language
 * spoken and the translated voice are fixed at join; the call holds the account's
 * preferences so a change on another device lands after it, not in the middle.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Share, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Text } from '@/components/ui/text';
import { WEB_BASE_URL } from '@/config/web-base-url';
import { forgetActiveCall, rememberActiveCall } from '@/conference/active-call';
import { callPreferencesPatch, type CallPreferences } from '@/conference/call-preferences';
import { getConferenceToken } from '@/conference/conference-token';
import { meetingLegVoice } from '@/conference/meeting-voice';
import type { PreJoinChoice } from '@/conference/pre-join-choice';
import { useCallScreenChrome } from '@/conference/use-call-screen-chrome';
import { useCallTranscript } from '@/conference/use-call-transcript';
import { useConferenceNative } from '@/conference/use-conference-native';
import { useMicProcessingReader } from '@/conference/use-mic-processing-reader';
import { useOriginalVoicesVolume } from '@/conference/use-original-voices-volume';
import { useT } from '@/i18n/locale-provider';
import { updateAccountPreferences, useAccountPreferences } from '@/preferences/account-preferences';
import { useHoldAccountPreferences } from '@/preferences/use-hold-account-preferences';
import { CallControlBar } from './call-control-bar';
import { CallDeadEnd } from './call-dead-end';
import { CallHeader } from './call-header';
import { CallSheets, type CallSheet } from './call-sheets';
import { CaptionBand } from './caption-band';
import { VideoGrid } from './video-grid';

const FILL = { flex: 1 } as const;

interface CallViewProps {
  roomId: string;
  choice: PreJoinChoice;
  /** Out of the call to the lobby: the dead ends, with no meeting to sum up. */
  onBackToLobby: () => void;
  /** To the end screen: Leave, or the owner ending a call this person was in. */
  onEnded: () => void;
}

export function CallView({ roomId, choice, onBackToLobby, onEnded }: CallViewProps) {
  const t = useT();
  const { preferences } = useAccountPreferences();
  const [sheet, setSheet] = useState<CallSheet | null>(null);

  // The voice the speaker leg is built with: the account's, as the pre-join screen
  // left it, read once at join.
  const [voice] = useState(() => meetingLegVoice(preferences, choice.sourceLanguage));
  useHoldAccountPreferences(true);
  const readMicProcessing = useMicProcessingReader();

  const conference = useConferenceNative(roomId, {
    displayName: choice.displayName,
    sourceLanguage: choice.sourceLanguage,
    voice,
    ...(choice.cameraId ? { cameraId: choice.cameraId } : {}),
    getToken: getConferenceToken,
    micProcessing: readMicProcessing,
    startMuted: !choice.micOn,
    startCameraOff: !choice.camOn,
  });
  const { status, errorReason, localStream, peers, join, leave } = conference;

  // Join once on mount; leave() runs on unmount. A call left by navigating away is
  // remembered, so the lobby can bring the person back to its pre-join screen.
  useEffect(() => {
    rememberActiveCall(roomId);
    void join();
    return () => leave();
    // join/leave are stable useCallbacks; intentionally run once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const transcript = useCallTranscript(peers);
  const callPrefs: CallPreferences = preferences.call;
  const changeCallPrefs = useCallback(
    (patch: Partial<CallPreferences>) => updateAccountPreferences(callPreferencesPatch(patch)),
    [],
  );
  useOriginalVoicesVolume(peers, callPrefs.originalVolume);

  useCallScreenChrome(status === 'in-call' || status === 'reconnecting', t);

  // A room that is gone is not one to bounce back into from the lobby.
  const callIsOver = errorReason === 'room-not-found' || errorReason === 'room-ended';
  useEffect(() => {
    if (callIsOver) forgetActiveCall(roomId);
  }, [callIsOver, roomId]);

  const onLeave = useCallback(() => {
    forgetActiveCall(roomId);
    leave();
    onEnded();
  }, [leave, onEnded, roomId]);
  const toLobby = useCallback(() => {
    forgetActiveCall(roomId);
    leave();
    onBackToLobby();
  }, [leave, onBackToLobby, roomId]);

  // Only someone who was IN the call: `room-ended` also answers a join to a room
  // that had already ended, and that visitor keeps the "meeting ended" notice.
  const wasInCallRef = useRef(false);
  useEffect(() => {
    if (status === 'in-call') wasInCallRef.current = true;
  }, [status]);
  useEffect(() => {
    if (errorReason === 'room-ended' && wasInCallRef.current) onLeave();
  }, [errorReason, onLeave]);

  const banner = useMemo(() => {
    if (status === 'connecting') return t('common.conference.connecting');
    if (status === 'reconnecting') {
      return t('common.conference.reconnecting', {
        attempt: conference.reconnectAttempt,
        cap: conference.reconnectCap,
      });
    }
    if (status === 'in-call' && peers.size === 0) return t('common.conference.waiting');
    if (errorReason === 'audio-only') return t('common.conference.permissionDeniedAudioOnly');
    return undefined;
  }, [status, conference.reconnectAttempt, conference.reconnectCap, peers.size, errorReason, t]);

  if (status === 'error' || status === 'disconnected') {
    return (
      <CallDeadEnd
        t={t}
        reason={errorReason}
        disconnected={status === 'disconnected'}
        onBackToLobby={toLobby}
      />
    );
  }

  const inviteUrl = `${WEB_BASE_URL}/conference/${encodeURIComponent(roomId)}`;
  const shareInvite = () => {
    void Share.share({ message: inviteUrl }).catch(() => undefined);
  };

  return (
    <View className="flex-1 bg-background">
      <SafeAreaView style={FILL}>
        <CallHeader
          t={t}
          roomId={roomId}
          inviteUrl={inviteUrl}
          language={choice.sourceLanguage}
          participantCount={peers.size + 1}
          onShowQr={() => setSheet('qr')}
          onShowRoster={() => setSheet('roster')}
        />
        {banner ? <Readout text={banner} /> : null}
        {/* Translation ended for good: a readout; the call goes on untranslated. */}
        {conference.translationEnded ? (
          <Readout
            text={t(
              conference.translationEnded === 'credits_exhausted'
                ? 'common.conference.translationEndedNoCredits'
                : 'common.conference.translationEnded',
            )}
          />
        ) : null}

        {localStream ? (
          <VideoGrid
            localStream={localStream}
            localLabel={choice.displayName}
            localMuted={conference.localMuted}
            localVideoEnabled={conference.localVideoEnabled}
            localTranslating={conference.localTranslating}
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

        <CaptionBand peers={peers} captions={callPrefs.captions} size={callPrefs.captionSize} />

        <CallControlBar
          t={t}
          muted={conference.localMuted}
          videoEnabled={conference.localVideoEnabled}
          onToggleMute={conference.toggleMute}
          onToggleVideo={conference.toggleVideo}
          onShowListening={() => setSheet('listening')}
          onShowChat={() => setSheet('chat')}
          onShowTranscript={() => setSheet('transcript')}
          onLeave={onLeave}
        />
      </SafeAreaView>

      <CallSheets
        t={t}
        open={sheet}
        onClose={() => setSheet(null)}
        conference={conference}
        choice={choice}
        transcript={transcript}
        inviteUrl={inviteUrl}
        onShare={shareInvite}
        callPrefs={callPrefs}
        onCallPrefs={changeCallPrefs}
      />
    </View>
  );
}

function Readout({ text }: { text: string }) {
  return (
    <Text className="px-4 py-2 text-center text-sm text-prose" accessibilityLiveRegion="polite">
      {text}
    </Text>
  );
}
