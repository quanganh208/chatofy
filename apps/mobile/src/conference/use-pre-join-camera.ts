/**
 * The pre-join camera preview: opened while `open` holds (camera on, screen in front,
 * app in the foreground, not yet released), closed otherwise. Each open waits for the
 * one before it to settle, because a camera still opening refuses a second, and a
 * preview that lands after its effect was cancelled or the screen released stops itself.
 */

import { useCallback, useRef, useState, type RefObject } from 'react';
import { useFocusEffect } from 'expo-router';
import { mediaDevices, type MediaStream } from 'react-native-webrtc';

function stopStream(stream: MediaStream | null): void {
  stream?.getTracks().forEach((track) => track.stop());
}

export interface PreJoinCamera {
  /** The preview; null while closed, not yet open, or refused. */
  stream: MediaStream | null;
  /** Stops the preview now and resolves once any open still in flight has settled. */
  stop: () => Promise<void>;
}

export function usePreJoinCamera(options: {
  open: boolean;
  camId?: string;
  /** Set by the screen's release before the render that closes the preview. */
  releasedRef: RefObject<boolean>;
  permissions: () => Promise<void>;
  /** Called after a successful open, when device labels have become readable. */
  onOpened: () => void;
}): PreJoinCamera {
  const { open, camId, releasedRef, permissions, onOpened } = options;
  const [stream, setStream] = useState<MediaStream | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const openingRef = useRef<Promise<void>>(Promise.resolve());

  const close = useCallback(() => {
    stopStream(streamRef.current);
    streamRef.current = null;
    setStream(null);
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (!open) return;
      let cancelled = false;
      const previous = openingRef.current;
      openingRef.current = (async () => {
        await previous;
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
          onOpened();
        } catch {
          // The preview is optional; the call asks for media again and handles a refusal.
        }
      })();
      return () => {
        cancelled = true;
        close();
      };
    }, [open, camId, releasedRef, permissions, onOpened, close]),
  );

  const stop = useCallback(async () => {
    close();
    await openingRef.current;
  }, [close]);

  return { stream, stop };
}
