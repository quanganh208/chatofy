/**
 * Plays a stored conversation's recording: web's `useConversationPlayer`, on
 * `expo-audio`.
 *
 * Nothing is fetched on mount. Most readers open a conversation to read it, so the
 * first press of play (or of a turn's time) fetches the recording into the cache
 * (`cachedRecording`) and plays the local copy — the route needs a bearer token,
 * which is sent once by that fetch instead of by the player on every range read.
 *
 * A time pressed means "play from here", so `seekTo` starts playback even from a
 * stop; dragging the scrubber only moves the position (`scrubTo`), which is a
 * different intent. The position and the total are in ms; the total is the stored
 * duration the caller passes, because a recorder-made WebM carries none of its own.
 *
 * After a failure, play (or a turn's time) tries again (`recordingRetry`): a fetch
 * that failed is fetched again; a file the player could not open is deleted and
 * fetched afresh once per visit, since a second failure is the file's format, which
 * the same bytes again cannot fix. The failed line goes the moment a retry starts:
 * the old error is ignored until the player reports on the new file.
 *
 * `expo-audio` is loaded through `optionalNative`: on a development client built
 * before it was added, the hook is a player that reports the recording as failed to
 * load rather than crashing the screen.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { optionalNative } from '@/native/optional-native';
import { cachedRecording, forgetRecording } from './conversation-files';
import { recordingRetry } from './recording-retry';

/* eslint-disable @typescript-eslint/no-require-imports -- loaded only when the native half exists */
type ExpoAudio = typeof import('expo-audio');
const audio = optionalNative<ExpoAudio>('ExpoAudio', () => require('expo-audio'));
/* eslint-enable @typescript-eslint/no-require-imports */

export interface RecordingPlayer {
  playing: boolean;
  /** Fetching the bytes or waiting for the player to load them. */
  loading: boolean;
  /** The recording could not be fetched or played. */
  failed: boolean;
  /** It failed to open again after a fresh copy: this phone cannot play it, no retry. */
  unplayable: boolean;
  /** Position in the recording, in ms. */
  positionMs: number;
  /** Play if paused, pause if playing; loads on the first call. */
  toggle: () => void;
  /** Jump to `ms` and play, loading first if necessary. */
  seekTo: (ms: number) => void;
  /** Move to `ms` without starting playback. */
  scrubTo: (ms: number) => void;
}

function useExpoAudioPlayer(lib: ExpoAudio, conversationId: string): RecordingPlayer {
  const player = lib.useAudioPlayer(null, { updateInterval: 250 });
  const status = lib.useAudioPlayerStatus(player);
  const [src, setSrc] = useState<string | null>(null);
  const [fetching, setFetching] = useState(false);
  const [fetchFailed, setFetchFailed] = useState(false);
  const [scrubbedMs, setScrubbedMs] = useState(0);
  // What to do once the bytes are in the player: where to jump, and whether to play.
  const pendingRef = useRef<{ ms: number | null; play: boolean }>({ ms: null, play: false });
  const abortRef = useRef<AbortController | null>(null);
  // This visit already deleted an unplayable copy and fetched it again.
  const [freshRetryUsed, setFreshRetryUsed] = useState(false);
  // The player's status when a retry began: its error is the old file's, not news.
  const [staleStatus, setStaleStatus] = useState<typeof status | null>(null);
  // Latched: Android reports a decode error for one status update and clears it on
  // the next, so the live field alone would read as "still loading" for good.
  const [playerError, setPlayerError] = useState(false);
  if (src !== null && status.error !== null && status !== staleStatus && !playerError) {
    // Adjusting state while rendering, from the status just received (React's
    // documented alternative to an effect); it settles in one extra render.
    setPlayerError(true);
  }

  useEffect(
    () => () => {
      abortRef.current?.abort();
    },
    [],
  );

  const start = useCallback(() => {
    // Heard through the silent switch: pressing play is an explicit request.
    void lib.setAudioModeAsync({ playsInSilentMode: true }).catch(() => undefined);
    player.play();
  }, [lib, player]);

  const load = (
    then: { ms: number | null; play: boolean },
    retry: 'refetch' | 'refetch-fresh' | null = null,
  ) => {
    pendingRef.current = then;
    if ((src !== null && retry === null) || abortRef.current !== null) return;
    if (retry !== null) {
      setStaleStatus(status);
      setPlayerError(false);
      setSrc(null);
    }
    if (retry === 'refetch-fresh') {
      // The player could not open the cached copy: drop it so the fetch is fresh.
      setFreshRetryUsed(true);
      forgetRecording(conversationId);
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setFetching(true);
    setFetchFailed(false);
    cachedRecording(conversationId, controller.signal)
      .then(({ uri }) => {
        if (controller.signal.aborted) return;
        player.replace({ uri });
        setSrc(uri);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFetchFailed(true);
      })
      .finally(() => {
        if (abortRef.current === controller) abortRef.current = null;
        if (!controller.signal.aborted) setFetching(false);
      });
  };

  // Once the player has the bytes, apply what was asked before they arrived.
  useEffect(() => {
    if (src === null || !status.isLoaded) return;
    const { ms, play } = pendingRef.current;
    pendingRef.current = { ms: null, play: false };
    if (ms !== null) void player.seekTo(ms / 1000).catch(() => undefined);
    if (play) start();
  }, [src, status.isLoaded, player, start]);

  const playerFailed = src !== null && playerError;
  const failed = fetchFailed || playerFailed;
  const retry = () => recordingRetry({ fetchFailed, playerFailed, freshRetryUsed });

  const toggle = () => {
    if (failed) {
      const how = retry();
      if (how !== 'none') load({ ms: scrubbedMs > 0 ? scrubbedMs : null, play: true }, how);
      return;
    }
    if (src === null) {
      load({ ms: pendingRef.current.ms ?? (scrubbedMs > 0 ? scrubbedMs : null), play: true });
      return;
    }
    if (status.playing) {
      player.pause();
      return;
    }
    // Pressed again after the end: from the start, as a browser's audio does.
    if (status.didJustFinish || (status.duration > 0 && status.currentTime >= status.duration)) {
      void player.seekTo(0).catch(() => undefined);
    }
    start();
  };

  const seekTo = (ms: number) => {
    setScrubbedMs(ms);
    if (failed) {
      const how = retry();
      if (how !== 'none') load({ ms, play: true }, how);
      return;
    }
    if (src === null) {
      load({ ms, play: true });
      return;
    }
    void player
      .seekTo(ms / 1000)
      .catch(() => undefined)
      .then(start);
  };

  const scrubTo = (ms: number) => {
    setScrubbedMs(ms);
    if (src === null || !status.isLoaded) {
      pendingRef.current = { ...pendingRef.current, ms };
      return;
    }
    void player.seekTo(ms / 1000).catch(() => undefined);
  };

  const loaded = src !== null && status.isLoaded;
  return {
    playing: status.playing,
    loading: fetching || (src !== null && !status.isLoaded && !playerFailed),
    failed,
    unplayable: playerFailed && freshRetryUsed,
    positionMs: loaded ? Math.round(status.currentTime * 1000) : scrubbedMs,
    toggle,
    seekTo,
    scrubTo,
  };
}

/** The player on a client without `expo-audio`: every press says it could not load. */
function useUnavailablePlayer(): RecordingPlayer {
  const [failed, setFailed] = useState(false);
  const fail = () => setFailed(true);
  return {
    playing: false,
    loading: false,
    failed,
    unplayable: false,
    positionMs: 0,
    toggle: fail,
    seekTo: fail,
    scrubTo: () => undefined,
  };
}

/** The recording player for `conversationId`, chosen once for this build. */
export const useRecordingPlayer: (conversationId: string) => RecordingPlayer = audio
  ? function useAudioRecordingPlayer(conversationId: string) {
      return useExpoAudioPlayer(audio, conversationId);
    }
  : useUnavailablePlayer;
