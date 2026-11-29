import { useCallback, useRef, useState } from 'react';

/**
 * State whose updates are applied at once to a ref and then handed to React.
 *
 * For a value a handler must read and act on in the same call: building the next
 * settings inside a `setState` updater and messaging the worker from there is a
 * side effect React may run twice, which would reopen a running capture twice.
 * Here the next value is computed outside React, from the newest one including
 * an update not rendered yet, so the message can go out once, after.
 */
export function useLatestState<T>(): readonly [
  T | undefined,
  (next: (current: T | undefined) => T | undefined) => T | undefined,
] {
  const [value, setValue] = useState<T>();
  const latest = useRef<T | undefined>(undefined);
  const update = useCallback((next: (current: T | undefined) => T | undefined) => {
    const resolved = next(latest.current);
    latest.current = resolved;
    setValue(resolved);
    return resolved;
  }, []);
  return [value, update] as const;
}
