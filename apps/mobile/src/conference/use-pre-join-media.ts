/**
 * The pre-join screen's own camera and microphone — web's `use-pre-join-media.ts`:
 * a camera preview, the devices to pick from, and how loud the microphone is.
 *
 * Separate from the call's media on purpose: the call opens its devices when it
 * joins and again on every reconnect, so it cannot borrow what this screen holds.
 * This exists to answer "can they see me, can they hear me" before joining, and
 * `release()` lets go of all of it before the call opens its own.
 *
 * The camera is react-native-webrtc's, opened only while the camera is on and the
 * screen is in front (a phone will not reliably run two cameras). The meter is the
 * app's PCM recorder — the one the call's translation reads — under the microphone
 * lock, so a conversation running on the translate tab keeps its microphone and the
 * meter simply reads nothing.
 */

import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { mediaDevices, type MediaStream } from 'react-native-webrtc';
import type { MicProcessing } from '@chatofy/types';
import { micLock } from '@/translate/mic-lock';
import { requestAndroidPermissions } from './conference-signaling';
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
  level: number;
  /** Stops the preview and the meter, resolving once the recorder has let go. */
  release: () => Promise<void>;
}

/** Every third buffer (~64 ms at 48 kHz): fast enough to follow speech, not a render per buffer. */
const METER_EVERY = 3;

function stopStream(stream: MediaStream | null): void {
  stream?.getTracks().forEach((track) => track.stop());
}

export function usePreJoinMedia(micProcessing: () => MicProcessing): PreJoinMedia {
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [camId, setCamId] = useState<string | undefined>(undefined);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [devices, setDevices] = useState<MediaDeviceEntry[]>([]);
  const [level, setLevel] = useState(0);
  const [released, setReleased] = useState(false);
  const streamRef = useRef<MediaStream | null>(null);
  /** The meter's last stop, awaited by `release` so the call never races it for the mic. */
  const meterStopRef = useRef<Promise<void>>(Promise.resolve());

  const enumerate = useCallback(() => {
    void mediaDevices
      .enumerateDevices()
      .then((list) => setDevices(Array.isArray(list) ? (list as MediaDeviceEntry[]) : []))
      .catch(() => {
        /* no list: the pickers offer the system default only */
      });
  }, []);

  // The camera preview, (re)opened when the camera or its device changes.
  useFocusEffect(
    useCallback(() => {
      if (!camOn || released) return;
      let cancelled = false;
      void (async () => {
        await requestAndroidPermissions();
        try {
          const next = (await mediaDevices.getUserMedia({
            video: camId ? { deviceId: camId } : true,
            audio: false,
          })) as MediaStream;
          if (cancelled) {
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
    }, [camOn, camId, released, enumerate]),
  );

  // The microphone meter. Stopping it is idempotent: the effect's cleanup and
  // `release` may both ask, and only the first stops the recorder.
  const meterRef = useRef<NativeAudioCapture | null>(null);
  const stopMeter = useCallback(() => {
    const capture = meterRef.current;
    if (!capture) return;
    meterRef.current = null;
    setLevel(0);
    // Given back at once, not after the stop: the call takes the same lock as it joins.
    micLock.release('conference');
    meterStopRef.current = capture
      .releaseSession()
      .catch((err: unknown) => console.log(`[pre-join] meter release failed: ${String(err)}`));
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (!micOn || released) return;
      if (!micLock.acquire('conference')) return;
      const capture = new NativeAudioCapture(micProcessing);
      meterRef.current = capture;
      let buffers = 0;
      capture
        .start((samples) => {
          buffers += 1;
          if (meterRef.current === capture && buffers % METER_EVERY === 0) {
            setLevel(micMeterLevel(samples));
          }
        })
        .then(enumerate)
        .catch((err: unknown) => {
          console.log(`[pre-join] microphone meter unavailable: ${String(err)}`);
          if (meterRef.current === capture) stopMeter();
        });
      return stopMeter;
    }, [micOn, released, micProcessing, enumerate, stopMeter]),
  );

  const release = useCallback(async () => {
    setReleased(true);
    stopStream(streamRef.current);
    streamRef.current = null;
    setStream(null);
    stopMeter();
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
