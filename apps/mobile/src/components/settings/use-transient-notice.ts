/**
 * A confirmation that a change took — web's success toast, said in the page instead
 * (the phone's frame keeps notices inline). It clears itself after a few seconds,
 * and a newer one replaces it.
 *
 * Holds whatever the page needs to word it at render time (a key, a name), so a
 * notice raised just before the interface language changes is drawn in the new one.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

const SHOWN_MS = 4000;

export interface TransientNotice<T> {
  notice: T | null;
  show: (value: T) => void;
  clear: () => void;
}

export function useTransientNotice<T = string>(): TransientNotice<T> {
  const [notice, setNotice] = useState<T | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clear = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
    setNotice(null);
  }, []);

  const show = useCallback((value: T) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setNotice(value);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      setNotice(null);
    }, SHOWN_MS);
  }, []);

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    [],
  );

  return { notice, show, clear };
}
