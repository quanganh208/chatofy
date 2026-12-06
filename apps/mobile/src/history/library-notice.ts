/**
 * The outcome of an action that ends by leaving its screen — a conversation or
 * glossary deleted from its own page, a glossary created from the list — said on the
 * screen the reader lands on. Web toasts these; the phone has no toast layer, so the
 * leaving screen leaves the sentence here and the landing screen takes it once, when
 * it comes into focus (`useLibraryNotice`).
 *
 * One slot per landing screen, so a sentence can never surface on a screen it was
 * not meant for. A sentence not taken within a few seconds is dropped: the screen
 * that left it went back somewhere else (a conversation opened from Usage, say), and
 * it would otherwise surface on the library much later, or for the next account.
 * A notice, like web's toast, does not outlive the visit: it is cleared when the
 * screen loses focus.
 */

import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';

export type NoticeSlot = 'history' | 'glossaries' | 'glossary';

/** Long enough for the leaving screen's back animation, short of any later visit. */
const TAKE_WITHIN_MS = 5000;

const pending = new Map<NoticeSlot, { message: string; leftAt: number }>();

/** Leaves `message` for `slot`'s screen, if it comes into focus within a few seconds. */
export function leaveLibraryNotice(slot: NoticeSlot, message: string): void {
  pending.set(slot, { message, leftAt: Date.now() });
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
      pending.delete(slot);
      if (left !== undefined && Date.now() - left.leftAt <= TAKE_WITHIN_MS) {
        setNotice(left.message);
      }
      return () => setNotice(null);
    }, [slot]),
  );
  return [notice, setNotice] as const;
}

/** Drops every sentence not yet taken; for signing out, so none reaches the next account. */
export function clearLibraryNotices(): void {
  pending.clear();
}
