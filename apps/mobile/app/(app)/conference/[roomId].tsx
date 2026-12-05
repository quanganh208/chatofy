/**
 * A room: the pre-join screen first, then the call — web's `/conference/[roomId]`.
 *
 * The route is the room and nothing else, so a link (or a scanned code) opens here
 * exactly as the lobby does. Before joining, `PreJoinStage` shows the camera and
 * microphone, the name, the spoken language and the translated voice; Join now hands
 * what was settled to `CallView`, which runs the call.
 *
 * A room id is a server-minted cuid; anything else can never name a room, so it is
 * answered here, with no pre-join and no socket round trip.
 */

import { useCallback, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { conferenceRoomIdSchema } from '@chatofy/types/events';
import { CallDeadEnd } from '@/components/conference/call-dead-end';
import { CallView } from '@/components/conference/call-view';
import { PreJoinStage } from '@/components/conference/pre-join-stage';
import { forgetActiveCall } from '@/conference/active-call';
import type { PreJoinChoice } from '@/conference/pre-join-choice';
import { useT } from '@/i18n/locale-provider';

export default function ConferenceRoomScreen() {
  const t = useT();
  const router = useRouter();
  const params = useLocalSearchParams<{ roomId: string }>();
  const roomId = typeof params.roomId === 'string' ? params.roomId : '';
  const roomIdValid = conferenceRoomIdSchema.safeParse(roomId).success;

  // Who joined, once Join now was pressed. Null is the pre-join screen.
  const [joined, setJoined] = useState<PreJoinChoice | null>(null);

  // Back to the lobby already under this screen, not a second copy of it.
  const toLobby = useCallback(() => {
    forgetActiveCall(roomId);
    router.dismissTo('/conference');
  }, [router, roomId]);

  // Leaving a call, or the owner ending it, lands on the end screen: the meeting's
  // summary and its minutes. `replace`, so Back does not reopen this room's
  // pre-join screen and its camera.
  const toEndScreen = useCallback(() => {
    router.replace({ pathname: '/conference/ended', params: { roomId } });
  }, [router, roomId]);

  if (!roomIdValid) {
    return (
      <CallDeadEnd t={t} reason="room-not-found" disconnected={false} onBackToLobby={toLobby} />
    );
  }
  if (joined === null) return <PreJoinStage onJoin={setJoined} />;
  return <CallView roomId={roomId} choice={joined} onBackToLobby={toLobby} onEnded={toEndScreen} />;
}
