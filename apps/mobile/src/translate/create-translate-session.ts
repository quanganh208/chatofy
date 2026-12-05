/**
 * The translate session as the phone builds it: the shared `ConversationSession` fed
 * by the recording microphone, speaking through the native sink, its token refreshed
 * on a reconnect, and every event turned into the screen state handed in as `sinks`.
 * Built once per screen; the session starts and tears down its own resources per run.
 */

import type { Dispatch, SetStateAction } from 'react';
import {
  ConversationSession,
  TranslateSocket,
  cascadeRuntimeFor,
  pushedCaptureDeps,
  type ConversationStatus,
  type PauseInterval,
  type TurnKeyedAction,
} from '@chatofy/realtime-client';
import { authClient } from '@/clients/auth-client';
import { TRANSLATE_WS_URL } from '@/conference/conference-config';
import type { LanguageModeAnswer, TranslateError } from './conversation-identity';
import type { LevelStore } from './level-store';
import { micLock } from './mic-lock';
import { NativeTranslateAudioSink } from './native-translate-audio-sink';
import type { RecordingAudioCapture } from './recording-audio-capture';
import type { SessionEnv } from './session-env';
import { creditErrorCopy, startFailureKey } from './translate-refusal';

export interface TranslateSessionSinks {
  setStatus: (status: ConversationStatus) => void;
  setRecordingStartedAtMs: Dispatch<SetStateAction<number | null>>;
  levels: LevelStore;
  setMicPaused: (paused: boolean) => void;
  setError: (error: TranslateError | null) => void;
  setLanguageMode: (answer: LanguageModeAnswer | null) => void;
  setPauses: (pauses: readonly PauseInterval[]) => void;
  dispatch: Dispatch<TurnKeyedAction>;
}

export function createTranslateSession(
  live: SessionEnv,
  capture: RecordingAudioCapture,
  sinks: TranslateSessionSinks,
): ConversationSession {
  return new ConversationSession(
    {
      ...pushedCaptureDeps(capture),
      // Read when the run starts, a moment before the socket opens; a reconnect
      // reads it again, refreshed as reconnecting begins.
      createSocket: (handlers, connection) =>
        new TranslateSocket(TRANSLATE_WS_URL, handlers, live.token, connection?.resumeKey),
      // Translations go to the phone's speaker through a native sink, a gain
      // stage per language in front of it.
      createPlaybackSink: (_context, onTurnDrained) => {
        const sink = new NativeTranslateAudioSink(onTurnDrained, (language) =>
          live.volumeFor(language),
        );
        live.setSink(sink);
        return sink;
      },
    },
    {
      onStatus: (next) => {
        // A dropped socket is replaced a moment from now, and the run's token may
        // have expired since it started (an app back from the background).
        if (next === 'reconnecting') {
          void authClient
            .getAccessToken()
            .then((token) => live.setToken(token))
            .catch((err: unknown) =>
              console.log(`[translate] token refresh failed: ${String(err)}`),
            );
        }
        // The recorder is open once the session listens: its start is the origin
        // every position in the recording is measured from.
        if (next !== 'idle' && next !== 'connecting') {
          sinks.setRecordingStartedAtMs((known) => known ?? capture.startedAtMs);
        }
        sinks.setStatus(next);
      },
      onLevel: (next) => sinks.levels.set(next),
      // Fires only in half duplex (echo cancellation off): the pump ignores the
      // microphone while a translation is audible, and the screen says so.
      onMuted: sinks.setMicPaused,
      onError: (message, cause) => {
        if (message === null) {
          sinks.setError(null);
          return;
        }
        const credit = creditErrorCopy(cause, live);
        if (credit) {
          sinks.setError(
            credit.amount
              ? { key: credit.key, amount: credit.amount, notice: credit.notice }
              : { key: credit.key, notice: credit.notice },
          );
          return;
        }
        // Never `message`: it is English, for logs. The code picks the words.
        sinks.setError({ key: startFailureKey(message, cause), notice: false });
      },
      onLanguageMode: (mode, reason) =>
        sinks.setLanguageMode(reason === undefined ? { mode } : { mode, reason }),
      onEchoHeard: () => {},
      onServerEvent: (event) => {
        live.observe(event);
        sinks.dispatch(event);
      },
      onReset: () => {
        live.resetCredits();
        sinks.dispatch({ type: 'transcript.reset' });
      },
      onPauses: sinks.setPauses,
      onTurnAbandoned: (sessionId, reason) =>
        sinks.dispatch({
          type: 'transcript.turnAbandoned',
          sessionId: sessionId ?? undefined,
          reason,
        }),
      onTurnCaptured: ({ sessionId, cutForced, openedAt, closedAt, preRollMs }) =>
        sinks.dispatch({
          type: 'transcript.turnCaptureRecorded',
          sessionId,
          cutForced,
          openedAt,
          closedAt,
          preRollMs,
        }),
      // The last moment to give everything back: the transcript's unplaced turns,
      // the microphone owner, and the iOS audio session. The audio session is
      // shared with a meeting, so only the lock's holder lets it go.
      onStopped: () => {
        live.setSink(null);
        sinks.setMicPaused(false);
        sinks.dispatch({ type: 'transcript.settled' });
        if (!micLock.release('translate')) return;
        capture
          .releaseSession()
          .catch((err: unknown) => console.warn('[translate] audio session release failed', err));
      },
      onLog: (message) => console.log(`[translate] ${message}`),
    },
    // The phone's loudspeaker is next to its microphone: while a translation is
    // sounding it must not open a turn of its own.
    () => ({
      ...cascadeRuntimeFor(live.mic),
      // A dropped socket is replaced rather than ending the conversation.
      reconnectOnDrop: true,
      receivedSounding: () => live.sink?.isPlaying ?? false,
      ...(live.conversationId === undefined ? {} : { conversationId: live.conversationId }),
    }),
  );
}
