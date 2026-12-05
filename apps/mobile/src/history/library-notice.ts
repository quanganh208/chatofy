/**
 * The outcome of an action that ends by leaving its screen — a conversation or
 * glossary deleted from its own page, a glossary created from the list — said on the
 * screen the reader lands on. Web toasts these; the phone has no toast layer, so the
 * leaving screen leaves the sentence here and the landing screen takes it once, when
 * it comes into focus (`useLibraryNotice`).
 *
 * One slot per landing screen, so a sentence can never surface on a screen it was
 * not meant for.
 */

import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';

export type NoticeSlot = 'history' | 'glossaries' | 'glossary';

const pending = new Map<NoticeSlot, string>();

/** Leaves `message` for the next time `slot`'s screen comes into focus. */
export function leaveLibraryNotice(slot: NoticeSlot, message: string): void {
  pending.set(slot, message);
}

/**
 * The sentence left for this screen, taken on focus, and a setter for the screen's
 * own outcomes, which replace it. Cleared with `null`.
 */
export function useLibraryNotice(slot: NoticeSlot) {
  const [notice, setNotice] = useState<string | null>(null);
  useFocusEffect(
    // Focus is the event that hands the sentence over, and it comes from outside
    // React (the navigator), so the state set here is the intended re-render.
    // eslint-disable-next-line @eslint-react/set-state-in-effect
    useCallback(() => {
      const left = pending.get(slot);
      if (left === undefined) return;
      pending.delete(slot);
      setNotice(left);
    }, [slot]),
  );
  return [notice, setNotice] as const;
}
