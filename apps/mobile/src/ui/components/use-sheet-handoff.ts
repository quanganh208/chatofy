/**
 * One sheet open at a time, and a safe way to go from one straight to another — a
 * menu's Rename to the rename sheet, say.
 *
 * Each sheet is its own `Modal`. UIKit will not present a modal while another is
 * still sliding away, so on iOS swapping `visible` in one render leaves the second
 * sheet unshown. There the next sheet waits for the first one's `onDismiss`; Android
 * has no such rule, and swaps at once. Every sheet in the set takes `onDismiss`.
 */

import { useCallback, useRef, useState } from 'react';
import { Platform } from 'react-native';

export function useSheetHandoff<Sheet extends string>() {
  const [open, setOpen] = useState<Sheet | null>(null);
  const queuedRef = useRef<Sheet | null>(null);

  /** Close what is open and open `next` once it is gone. */
  const handOff = useCallback((next: Sheet) => {
    if (Platform.OS !== 'ios') {
      setOpen(next);
      return;
    }
    queuedRef.current = next;
    setOpen(null);
  }, []);

  const onDismiss = useCallback(() => {
    const next = queuedRef.current;
    if (next === null) return;
    queuedRef.current = null;
    setOpen(next);
  }, []);

  return { open, setOpen, handOff, onDismiss };
}
