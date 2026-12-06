/**
 * A number that changes many times a second (the microphone meter's level), kept
 * outside React state so only the component that draws it re-renders — not the
 * whole pre-join screen around it. Read with `useSyncExternalStore`.
 *
 * Pure (no React Native imports), so it runs under `node --test`.
 */
export interface LevelStore {
  get: () => number;
  set: (value: number) => void;
  subscribe: (listener: () => void) => () => void;
}

export function createLevelStore(initial = 0): LevelStore {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set: (next) => {
      if (next === value) return;
      value = next;
      for (const listener of listeners) listener();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
