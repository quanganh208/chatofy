/**
 * One translate conversation on the phone: the shared session from
 * `@chatofy/realtime-client` (the same turn-taking, cascade and `/ws/translate`
 * contract web runs) fed by the native microphone and speaking through the
 * phone's speaker.
 *
 * What it adds on top of the session is only the platform: mic + permission, the
 * recording, the access token, the microphone lock shared with meetings, the volume
 * per language, and turning the session's events into state a screen can render. The
 * people in the conversation are edited through the same reducer the socket feeds.
 */

import { useCallback, useEffect, useReducer, useState } from 'react';
import {
  CASCADE_STREAM_COMMITTED,
  ConversationSession,
  TranslateSocket,
  attributionStats,
  cascadeRuntimeFor,
  initialTurnKeyedTranscript,
  liveTurnsInOrder,
  pushedCaptureDeps,
  turnKeyedTranscriptReducer,
  type AttributionStats,
  type ConversationStatus,
  type LiveTurn,
  type PauseInterval,
  type TurnKeyedTranscript,
} from '@chatofy/realtime-client';
import type { LanguageCode, MicProcessing, SessionOptions, TranslationHints } from '@chatofy/types';
import { useT } from '@/i18n/locale-provider';
import { authClient } from '@/clients/auth-client';
import { SignedOutError } from '@/clients/auth-client.interface';
import { TRANSLATE_WS_URL } from '@/conference/conference-config';
import type {
  ConversationIdentity,
  LanguageModeAnswer,
  TranslateError,
} from './conversation-identity';
import { micLock } from './mic-lock';
import { NativeTranslateAudioSink } from './native-translate-audio-sink';
import { RecordingAudioCapture, type ConversationRecording } from './recording-audio-capture';
import { SessionEnv } from './session-env';
import { asksTwoWay, type ConversationMode } from './translate-mode';
import { creditErrorCopy, startFailureKey } from './translate-refusal';
import type { SessionSpeakerActions } from './speaker-actions';

export type { ConversationIdentity, LanguageModeAnswer, TranslateError };

const NO_PAUSES: readonly PauseInterval[] = [];

export interface StartRequest {
  pair: SessionOptions['languagePair'];
  mode: ConversationMode;
  /** The voice fields, per language: `sessionVoiceOptions`. */
  voice: Pick<
    SessionOptions,
    'voiceGender' | 'voiceOutput' | 'speed' | 'voice' | 'voiceByLanguage'
  >;
  micProcessing: MicProcessing;
  /** The chosen AI Context; absent starts without one. */
  hints?: TranslationHints;
  /** A language's playback volume, the untagged (one-way) stage's when absent. */
  volumeFor: (language?: LanguageCode) => number;
}

export interface UseTranslateConversation extends SessionSpeakerActions {
  status: ConversationStatus;
  /** The reducer's state: finished turns, their captures, speakers and display text. */
  conversation: TurnKeyedTranscript;
  liveTurns: (LiveTurn & { sessionId: string })[];
  /** Microphone level, 0..1. */
  level: number;
  /** Half duplex: the microphone is ignored while a translation plays. */
  micPaused: boolean;
  error: TranslateError | null;
  languageMode: LanguageModeAnswer | null;
  identity: ConversationIdentity | null;
  pauses: readonly PauseInterval[];
  /** The pauses a stored offset leaves out: none when the recording ran through them. */
  offsetPauses: readonly PauseInterval[];
  /** When the recorder started for the conversation on screen, epoch ms. */
  recordingStartedAtMs: number | null;
  /** The finished recording, once the conversation has stopped. */
  recording: ConversationRecording | null;
  stats: AttributionStats;
  start: (request: StartRequest) => Promise<void>;
  /** Stops now. Turns still being translated are lost. */
  stop: () => void;
  /** Lets turns in flight finish and be spoken, then stops. */
  end: () => void;
  pause: () => void;
  resume: () => void;
  /** Moves one language's playback volume now (the untagged stage when absent). */
  setVolume: (volume: number, language?: LanguageCode) => void;
}

export function useTranslateConversation(): UseTranslateConversation {
  const t = useT();
  const [status, setStatus] = useState<ConversationStatus>('idle');
  const [conversation, dispatch] = useReducer(
    turnKeyedTranscriptReducer,
    initialTurnKeyedTranscript,
  );
  const [error, setError] = useState<TranslateError | null>(null);
  const [level, setLevel] = useState(0);
  const [micPaused, setMicPaused] = useState(false);
  const [languageMode, setLanguageMode] = useState<LanguageModeAnswer | null>(null);
  const [identity, setIdentity] = useState<ConversationIdentity | null>(null);
  const [pauses, setPauses] = useState<readonly PauseInterval[]>(NO_PAUSES);
  const [recordingStartedAtMs, setRecordingStartedAtMs] = useState<number | null>(null);
  const [recording, setRecording] = useState<ConversationRecording | null>(null);

  const [live] = useState(() => new SessionEnv());
  // One recorder and one session for the life of the screen: the session starts and
  // tears down its own resources per run.
  const [capture] = useState(() => new RecordingAudioCapture(() => live.mic));
  const [session] = useState(
    () =>
      new ConversationSession(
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
              setRecordingStartedAtMs((known) => known ?? capture.startedAtMs);
            }
            setStatus(next);
          },
          onLevel: setLevel,
          // Fires only in half duplex (echo cancellation off): the pump ignores the
          // microphone while a translation is audible, and the screen says so.
          onMuted: setMicPaused,
          onError: (message, cause) => {
            if (message === null) {
              setError(null);
              return;
            }
            const credit = creditErrorCopy(cause, live);
            if (credit) {
              setError(
                credit.amount
                  ? { key: credit.key, amount: credit.amount, notice: credit.notice }
                  : { key: credit.key, notice: credit.notice },
              );
              return;
            }
            // Never `message`: it is English, for logs. The code picks the words.
            setError({ key: startFailureKey(message, cause), notice: false });
          },
          onLanguageMode: (mode, reason) =>
            setLanguageMode(reason === undefined ? { mode } : { mode, reason }),
          onEchoHeard: () => {},
          onServerEvent: (event) => {
            live.observe(event);
            dispatch(event);
          },
          onReset: () => {
            live.resetCredits();
            dispatch({ type: 'transcript.reset' });
          },
          onPauses: setPauses,
          onTurnAbandoned: (sessionId, reason) =>
            dispatch({
              type: 'transcript.turnAbandoned',
              sessionId: sessionId ?? undefined,
              reason,
            }),
          onTurnCaptured: ({ sessionId, cutForced, openedAt, closedAt, preRollMs }) =>
            dispatch({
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
            setMicPaused(false);
            dispatch({ type: 'transcript.settled' });
            if (!micLock.release('translate')) return;
            capture
              .releaseSession()
              .catch((err: unknown) =>
                console.warn('[translate] audio session release failed', err),
              );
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
      ),
  );

  const start = useCallback(
    async (request: StartRequest) => {
      if (session.isRunning) return;
      if (!micLock.acquire('translate')) {
        setError({ key: 'mobile.translate.micInUse' });
        return;
      }
      // Read by the recorder as it opens: a change in Settings applies from the next start.
      live.setMic(request.micProcessing);
      live.setVolumeReader(request.volumeFor);
      const stopsBefore = live.stops;
      try {
        live.setToken(await authClient.getAccessToken());
      } catch (err) {
        micLock.release('translate');
        setError({
          key:
            err instanceof SignedOutError
              ? 'common.auth.signInAgain'
              : 'common.realtime.unreachable',
        });
        return;
      }
      // Left while the token was on its way: the microphone would open off screen.
      if (live.stops !== stopsBefore) return;

      const { pair } = request;
      const askedTwoWay = asksTwoWay(pair, request.mode);
      // Before `session.start`, which dispatches the reset: the id and the transcript
      // it names must change together.
      const id = globalThis.crypto.randomUUID();
      live.setConversationId(id);
      capture.prepare(id);
      setIdentity({ id, startedAt: new Date().toISOString(), pair, askedTwoWay });
      setLanguageMode(null);
      setMicPaused(false);
      setRecording(null);
      setRecordingStartedAtMs(null);

      await session.start({
        languagePair: pair,
        ...(askedTwoWay ? { twoWay: true } : {}),
        ...request.voice,
        streamCommitted: CASCADE_STREAM_COMMITTED,
        repairDisplay: true,
        ...(request.hints ? { hints: request.hints } : {}),
      });
      // A start abandoned part-way has no run to stop, so the lock is freed here.
      if (!session.isRunning) micLock.release('translate');
    },
    [session, live, capture],
  );

  // Collect the recording on the falling edge, whatever caused it: the recorder's own
  // stop is what finalises the file, so it is awaited before the file is read.
  useEffect(() => {
    if (status !== 'idle') return;
    let cancelled = false;
    void capture
      .stop()
      .then(() => {
        const finished = capture.takeRecording();
        if (!cancelled && finished) setRecording(finished);
      })
      .catch((err: unknown) => console.log(`[translate] recording not kept: ${String(err)}`));
    return () => {
      cancelled = true;
    };
  }, [status, capture]);

  const stop = useCallback(() => {
    live.noteStop();
    session.stop();
  }, [session, live]);
  const end = useCallback(() => session.finish(), [session]);
  const pause = useCallback(() => session.pause(), [session]);
  const resume = useCallback(() => session.resume(), [session]);
  const setVolume = useCallback(
    (volume: number, language?: LanguageCode) => live.sink?.setVolume(volume, language),
    [live],
  );

  // The placeholder name is written here, in the reader's language: the shared reducer
  // holds no dictionary. The number comes from the roster's counter.
  const { nextSpeakerNumber } = conversation;
  const addSpeaker = useCallback(
    () =>
      dispatch({
        type: 'transcript.speakerAdded',
        label: t('web.translate.speakerDefault', { number: nextSpeakerNumber }),
      }),
    [t, nextSpeakerNumber],
  );
  const renameSpeaker = useCallback(
    (speakerId: string, label: string) =>
      dispatch({ type: 'transcript.speakerRenamed', speakerId, label }),
    [],
  );
  const removeSpeaker = useCallback(
    (speakerId: string) => dispatch({ type: 'transcript.speakerRemoved', speakerId }),
    [],
  );
  const attributeTurn = useCallback(
    (sessionId: string, speakerId: string) =>
      dispatch({ type: 'transcript.turnAttributed', sessionId, speakerId }),
    [],
  );
  const unattributeTurn = useCallback(
    (sessionId: string) => dispatch({ type: 'transcript.turnUnattributed', sessionId }),
    [],
  );

  // Unmounting ends the conversation, so the microphone cannot outlive the screen.
  useEffect(() => stop, [stop]);

  return {
    status,
    conversation,
    liveTurns: liveTurnsInOrder(conversation),
    level,
    micPaused,
    error,
    languageMode,
    identity,
    pauses,
    offsetPauses: recordingStartedAtMs === null ? pauses : NO_PAUSES,
    recordingStartedAtMs,
    recording,
    stats: attributionStats(conversation),
    start,
    stop,
    end,
    pause,
    resume,
    setVolume,
    addSpeaker,
    renameSpeaker,
    removeSpeaker,
    attributeTurn,
    unattributeTurn,
  };
}
