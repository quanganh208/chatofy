/**
 * One sheet open at a time, and a safe way to go from one straight to another — a
 * menu's Rename to the rename sheet, say.
 *
 * Each sheet is its own `Modal`. UIKit will not present a modal while another is
 * still sliding away, so on iOS swapping `visible` in one render leaves the second
 * sheet unshown. There the next sheet waits for the first one's `onDismiss`; Android
 * has no such rule, and swaps at once. Every sheet in the set takes `onDismiss`.
 *
 * `onDismiss` has been reported not to fire on some React Native versions, so a timer
 * a little longer than the slide opens the next sheet anyway; whichever comes first
 * wins, and the other finds nothing queued.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

/** Longer than the Modal's slide-out, so the timer only acts when `onDismiss` did not. */
const DISMISS_FALLBACK_MS = 600;

export function useSheetHandoff<Sheet extends string>() {
  const [open, setOpen] = useState<Sheet | null>(null);
  const queuedRef = useRef<Sheet | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const onDismiss = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
    const next = queuedRef.current;
    if (next === null) return;
    queuedRef.current = null;
    setOpen(next);
  }, []);

  /** Close what is open and open `next` once it is gone. */
  const handOff = useCallback(
    (next: Sheet) => {
      if (Platform.OS !== 'ios') {
        setOpen(next);
        return;
      }
      queuedRef.current = next;
      setOpen(null);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(onDismiss, DISMISS_FALLBACK_MS);
    },
    [onDismiss],
  );

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    [],
  );

  return { open, setOpen, handOff, onDismiss };
}
