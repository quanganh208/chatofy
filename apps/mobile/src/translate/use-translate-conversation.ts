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

import { useCallback, useEffect, useMemo, useReducer, useState } from 'react';
import {
  CASCADE_STREAM_COMMITTED,
  attributionStats,
  initialTurnKeyedTranscript,
  liveTurnsInOrder,
  turnKeyedTranscriptReducer,
  type AttributionStats,
  type ConversationStatus,
  type LiveTurn,
  type PauseInterval,
  type TurnKeyedTranscript,
} from '@chatofy/realtime-client';
import type { LanguageCode, MicProcessing, SessionOptions, TranslationHints } from '@chatofy/types';
import { authClient } from '@/clients/auth-client';
import { SignedOutError } from '@/clients/auth-client.interface';
import type {
  ConversationIdentity,
  LanguageModeAnswer,
  TranslateError,
} from './conversation-identity';
import { micLock } from './mic-lock';
import { createTranslateSession } from './create-translate-session';
import { LevelStore } from './level-store';
import { RecordingAudioCapture, type ConversationRecording } from './recording-audio-capture';
import { SessionEnv } from './session-env';
import type { SessionSpeakerActions } from './speaker-actions';
import { asksTwoWay, type ConversationMode } from './translate-mode';
import { discardRecording } from './upload-conversation-audio';
import { useSessionSpeakerActions } from './use-session-speaker-actions';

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
  /** Microphone level, 0..1, outside React state so only the meter redraws. */
  levels: LevelStore;
  /** Half duplex: the microphone is ignored while a translation plays. */
  micPaused: boolean;
  error: TranslateError | null;
  languageMode: LanguageModeAnswer | null;
  identity: ConversationIdentity | null;
  /** Every pause; stored offsets and the recording both leave them out. */
  pauses: readonly PauseInterval[];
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
  const [status, setStatus] = useState<ConversationStatus>('idle');
  const [conversation, dispatch] = useReducer(
    turnKeyedTranscriptReducer,
    initialTurnKeyedTranscript,
  );
  const [error, setError] = useState<TranslateError | null>(null);
  const [levels] = useState(() => new LevelStore());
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
  const [session] = useState(() =>
    createTranslateSession(live, capture, {
      setStatus,
      setRecordingStartedAtMs,
      levels,
      setMicPaused,
      setError,
      setLanguageMode,
      setPauses,
      dispatch,
    }),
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
      // A recording the last run left behind is superseded by this one.
      const stale = capture.takeRecording();
      if (stale) discardRecording(stale);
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
        if (!finished) return;
        // A run started since: this file belongs to nobody now.
        if (cancelled) discardRecording(finished);
        else setRecording(finished);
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
  // The file pauses with the conversation, so nothing said while Paused is kept; it
  // resumes before the session listens again.
  const pause = useCallback(() => {
    session.pause();
    void capture.setFilePaused(true);
  }, [session, capture]);
  const resume = useCallback(() => {
    void capture.setFilePaused(false).then(() => session.resume());
  }, [session, capture]);
  const setVolume = useCallback(
    (volume: number, language?: LanguageCode) => live.sink?.setVolume(volume, language),
    [live],
  );

  const speakerActions = useSessionSpeakerActions(dispatch, conversation.nextSpeakerNumber);

  const liveTurns = useMemo(() => liveTurnsInOrder(conversation), [conversation]);
  const stats = useMemo(() => attributionStats(conversation), [conversation]);

  // Unmounting ends the conversation, so the microphone cannot outlive the screen.
  useEffect(() => stop, [stop]);

  return {
    status,
    conversation,
    liveTurns,
    levels,
    micPaused,
    error,
    languageMode,
    identity,
    pauses,
    recordingStartedAtMs,
    recording,
    stats,
    start,
    stop,
    end,
    pause,
    resume,
    setVolume,
    ...speakerActions,
  };
}
