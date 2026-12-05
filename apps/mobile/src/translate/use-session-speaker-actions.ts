/**
 * The roster edits of one conversation, dispatched into the same reducer the socket
 * feeds. The placeholder name is written here, in the reader's language: the shared
 * reducer holds no dictionary. Its number comes from the roster's own counter.
 */

import { useCallback, useMemo, type Dispatch } from 'react';
import type { TurnKeyedAction } from '@chatofy/realtime-client';
import { useT } from '@/i18n/locale-provider';
import type { SessionSpeakerActions } from './speaker-actions';

export function useSessionSpeakerActions(
  dispatch: Dispatch<TurnKeyedAction>,
  nextSpeakerNumber: number,
): SessionSpeakerActions {
  const t = useT();
  const addSpeaker = useCallback(
    () =>
      dispatch({
        type: 'transcript.speakerAdded',
        label: t('web.translate.speakerDefault', { number: nextSpeakerNumber }),
      }),
    [dispatch, t, nextSpeakerNumber],
  );
  return useMemo(
    () => ({
      addSpeaker,
      renameSpeaker: (speakerId: string, label: string) =>
        dispatch({ type: 'transcript.speakerRenamed', speakerId, label }),
      removeSpeaker: (speakerId: string) =>
        dispatch({ type: 'transcript.speakerRemoved', speakerId }),
      attributeTurn: (sessionId: string, speakerId: string) =>
        dispatch({ type: 'transcript.turnAttributed', sessionId, speakerId }),
      unattributeTurn: (sessionId: string) =>
        dispatch({ type: 'transcript.turnUnattributed', sessionId }),
    }),
    [dispatch, addSpeaker],
  );
}
