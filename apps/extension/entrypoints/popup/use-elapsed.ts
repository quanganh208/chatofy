import { useEffect, useState } from 'react';
import { formatElapsed } from '../../src/overlay-elapsed';

/**
 * The running capture's elapsed time, re-read once a second, in the same
 * `mm:ss` the overlay's indicator shows. Undefined while no start time is known —
 * the worker leaves it unset for a capture that began before it restarted.
 */
export function useElapsed(startedAt: number | undefined): string | undefined {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (startedAt === undefined) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [startedAt]);
  return startedAt === undefined ? undefined : formatElapsed(now - startedAt);
}
