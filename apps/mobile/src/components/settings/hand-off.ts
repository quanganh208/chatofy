/**
 * A result handed from a settings page to the page it goes back to, which says what
 * happened — web says it in a toast as its dialog returns to the list; the phone says
 * it on the list itself.
 *
 * In memory and read once: the hand-off is one navigation, and a later visit to the
 * list must not repeat it.
 */

export interface HandOff<T> {
  announce: (value: T) => void;
  /** The value, once: reading it removes it. */
  take: () => T | null;
}

export function createHandOff<T>(): HandOff<T> {
  let pending: T | null = null;
  return {
    announce: (value) => {
      pending = value;
    },
    take: () => {
      const value = pending;
      pending = null;
      return value;
    },
  };
}
