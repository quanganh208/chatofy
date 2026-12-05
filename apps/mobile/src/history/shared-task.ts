/**
 * One piece of work per key, shared by everyone who asks for it while it runs — the
 * recording fetch, which the player and Download recording may both want at once.
 *
 * A caller's `signal` stops only that caller waiting. When every caller that can
 * leave has left, nobody is waiting, so the work itself is aborted; a caller without
 * a signal waits to the end. `cancel` aborts the work for everyone: the thing it was
 * fetching was deleted.
 *
 * Pure (no React, no native module), so it is tested with `node --test`.
 */

interface Running<T> {
  promise: Promise<T>;
  controller: AbortController;
  /** Callers still waiting; `Infinity` once one can never leave. */
  waiters: number;
}

export function abortError(): Error {
  const error = new Error('Aborted');
  error.name = 'AbortError';
  return error;
}

export function createSharedTasks<T>() {
  const running = new Map<string, Running<T>>();

  const join = (
    key: string,
    start: (signal: AbortSignal) => Promise<T>,
    signal?: AbortSignal,
  ): Promise<T> => {
    if (signal?.aborted) return Promise.reject(abortError());
    let entry = running.get(key);
    if (!entry) {
      const controller = new AbortController();
      const created: Running<T> = {
        controller,
        waiters: 0,
        promise: Promise.resolve()
          .then(() => start(controller.signal))
          .finally(() => {
            if (running.get(key) === created) running.delete(key);
          }),
      };
      running.set(key, created);
      entry = created;
    }
    const joined = entry;
    if (!signal) {
      joined.waiters = Infinity;
      return joined.promise;
    }
    joined.waiters += 1;
    return new Promise<T>((resolve, reject) => {
      const leave = () => {
        reject(abortError());
        joined.waiters -= 1;
        if (joined.waiters > 0) return;
        // Nobody is waiting: stop the work, and let the next caller start afresh.
        if (running.get(key) === joined) running.delete(key);
        joined.controller.abort();
      };
      signal.addEventListener('abort', leave, { once: true });
      joined.promise
        .then(resolve, reject)
        .finally(() => signal.removeEventListener('abort', leave));
    });
  };

  /** Aborts `key`'s work for every caller and forgets it. */
  const cancel = (key: string): void => {
    const entry = running.get(key);
    if (!entry) return;
    running.delete(key);
    entry.controller.abort();
  };

  return { join, cancel, isRunning: (key: string) => running.has(key) };
}
