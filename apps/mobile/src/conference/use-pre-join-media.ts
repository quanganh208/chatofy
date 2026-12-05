/**
 * The pre-join screen's own camera and microphone — web's `use-pre-join-media.ts`:
 * a camera preview, the devices to pick from, and how loud the microphone is.
 *
 * Separate from the call's media on purpose: the call opens its devices when it
 * joins and again on every reconnect, so it cannot borrow what this screen holds.
 * This exists to answer "can they see me, can they hear me" before joining, and
 * `release()` lets go of all of it before the call opens its own.
 *
 * Both are held only while the screen is in front AND the app is in the foreground:
 * a backgrounded pre-join must not keep recording (iOS would, under the app's audio
 * background mode), and Android cuts the camera off there, so coming back reopens it.
 *
 * The camera is react-native-webrtc's, opened only while the camera is on (a phone will
 * not reliably run two cameras). The meter is the app's PCM recorder — the one the
 * call's translation reads — under its own meetings hold on the microphone
 * (`conference-mic-holders.ts`), so a conversation on the translate tab keeps its
 * microphone and a call still draining does not take the meter's away. The level lives
 * in a small store so only the meter re-renders as it moves.
 *
 * Android allows one permission request at a time, so camera and microphone are asked
 * for once, together, and both openings wait for that answer.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { mediaDevices, type MediaStream } from 'react-native-webrtc';
import type { MicProcessing } from '@chatofy/types';
import { conferenceMic, newConferenceMicHolder } from './conference-mic-holders';
import { requestAndroidPermissions } from './conference-signaling';
import { createLevelStore, type LevelStore } from './level-store';
import { NativeAudioCapture } from './native-audio-capture';
import { micMeterLevel, pickerDevices, type MediaDeviceEntry } from './pre-join-choice';

export interface PreJoinMedia {
  /** The camera preview; null while the camera is off, not yet open, or refused. */
  stream: MediaStream | null;
  micOn: boolean;
  camOn: boolean;
  setMicOn: (on: boolean) => void;
  setCamOn: (on: boolean) => void;
  mics: MediaDeviceEntry[];
  cams: MediaDeviceEntry[];
  /** The picked camera; undefined is the platform default. */
  camId?: string;
  setCamId: (id?: string) => void;
  /** Microphone loudness, 0–1. 0 while the microphone is off or held elsewhere. */
  level: LevelStore;
  /** Stops the preview and the meter, resolving once both have let go. */
  release: () => Promise<void>;
}

/** Every third buffer (~64 ms at 48 kHz): fast enough to follow speech. */
const METER_EVERY = 3;

function stopStream(stream: MediaStream | null): void {
  stream?.getTracks().forEach((track) => track.stop());
}

/** Whether the app is in the foreground, as state. */
function useAppActive(): boolean {
  const [active, setActive] = useState(AppState.currentState === 'active');
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => setActive(state === 'active'));
    return () => sub.remove();
  }, []);
  return active;
}

export function usePreJoinMedia(micProcessing: () => MicProcessing): PreJoinMedia {
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [camId, setCamId] = useState<string | undefined>(undefined);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [devices, setDevices] = useState<MediaDeviceEntry[]>([]);
  const [level] = useState(createLevelStore);
  const [released, setReleased] = useState(false);
  const [holder] = useState(() => newConferenceMicHolder('pre-join'));
  const appActive = useAppActive();
  const streamRef = useRef<MediaStream | null>(null);
  /** Set by `release` at once, before the render that cancels the effects. */
  const releasedRef = useRef(false);
  /** The one permission request, shared by the preview and the meter. */
  const permissionsRef = useRef<Promise<void> | null>(null);
  /** A preview still opening, awaited by `release` so the call never races it for the camera. */
  const openingRef = useRef<Promise<void>>(Promise.resolve());
  /** The meter's last stop, awaited by `release` so the call never races it for the mic. */
  const meterStopRef = useRef<Promise<void>>(Promise.resolve());

  const permissions = useCallback(() => {
    permissionsRef.current ??= requestAndroidPermissions().catch(() => undefined);
    return permissionsRef.current;
  }, []);

  const enumerate = useCallback(() => {
    void mediaDevices
      .enumerateDevices()
      .then((list) => setDevices(Array.isArray(list) ? (list as MediaDeviceEntry[]) : []))
      .catch(() => {
        /* no list: the pickers offer the system default only */
      });
  }, []);

  // The camera preview, (re)opened when the camera, its device or the foreground changes.
  useFocusEffect(
    useCallback(() => {
      if (!camOn || released || !appActive) return;
      let cancelled = false;
      openingRef.current = (async () => {
        await permissions();
        if (cancelled || releasedRef.current) return;
        try {
          const next = (await mediaDevices.getUserMedia({
            video: camId ? { deviceId: camId } : true,
            audio: false,
          })) as MediaStream;
          if (cancelled || releasedRef.current) {
            stopStream(next);
            return;
          }
          streamRef.current = next;
          setStream(next);
          // Labels come with the permission, so the list is read after the first open.
          enumerate();
        } catch {
          // The preview is optional; the call asks for media again and handles a refusal.
        }
      })();
      return () => {
        cancelled = true;
        stopStream(streamRef.current);
        streamRef.current = null;
        setStream(null);
      };
    }, [camOn, camId, released, appActive, permissions, enumerate]),
  );

  // The microphone meter. Stopping it is idempotent: the effect's cleanup and
  // `release` may both ask, and only the first stops the recorder.
  const meterRef = useRef<NativeAudioCapture | null>(null);
  const stopMeter = useCallback(() => {
    const capture = meterRef.current;
    if (!capture) return;
    meterRef.current = null;
    level.set(0);
    // The session goes back only when no call holds the microphone by now.
    const last = conferenceMic.release(holder);
    meterStopRef.current = (last ? capture.releaseSession() : capture.stop()).catch(
      (err: unknown) => console.log(`[pre-join] meter release failed: ${String(err)}`),
    );
  }, [level, holder]);

  useFocusEffect(
    useCallback(() => {
      if (!micOn || released || !appActive) return;
      let cancelled = false;
      void permissions().then(() => {
        if (cancelled || releasedRef.current || !conferenceMic.acquire(holder)) return;
        const capture = new NativeAudioCapture(micProcessing);
        meterRef.current = capture;
        let buffers = 0;
        capture
          .start((samples) => {
            buffers += 1;
            if (meterRef.current === capture && buffers % METER_EVERY === 0) {
              level.set(micMeterLevel(samples));
            }
          })
          .then(enumerate)
          .catch((err: unknown) => {
            console.log(`[pre-join] microphone meter unavailable: ${String(err)}`);
            if (meterRef.current === capture) stopMeter();
          });
      });
      return () => {
        cancelled = true;
        stopMeter();
      };
    }, [
      micOn,
      released,
      appActive,
      permissions,
      micProcessing,
      enumerate,
      stopMeter,
      level,
      holder,
    ]),
  );

  const release = useCallback(async () => {
    releasedRef.current = true;
    setReleased(true);
    stopStream(streamRef.current);
    streamRef.current = null;
    setStream(null);
    stopMeter();
    // A preview still opening sees `releasedRef` and stops what it opens.
    await openingRef.current;
    await meterStopRef.current;
  }, [stopMeter]);

  return {
    stream,
    micOn,
    camOn,
    setMicOn,
    setCamOn,
    mics: pickerDevices(devices, 'audioinput'),
    cams: pickerDevices(devices, 'videoinput'),
    camId,
    setCamId,
    level,
    release,
  };
}
