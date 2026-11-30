import { Injectable } from '@nestjs/common';

/** Long past any retry the client makes (two attempts of 8 s each). */
export const LEDGER_REPLAY_TTL_MS = 10 * 60_000;
/** A bound on memory; the oldest entries go first. */
export const LEDGER_REPLAY_MAX_ENTRIES = 10_000;

/**
 * Remembers the first call made under each idempotency key, so a client that
 * timed out and retried gets the first call's result instead of a second
 * lease or a second extension.
 *
 * The PROMISE is stored, not its result: a retry sent after the client's
 * timeout can arrive while the first call is still running, and must wait for
 * that one rather than start its own. A call that fails is forgotten, so its
 * retry runs — a failed ledger write has rolled back.
 *
 * In memory: a billing restart forgets it, and a retry that lands on the new
 * process opens a second lease. The first is never settled, so the lease
 * reaper gives its held credit back when it expires.
 */
@Injectable()
export class LedgerReplayCache {
  private readonly entries = new Map<
    string,
    { result: Promise<unknown>; expiresAt: number }
  >();

  constructor(private readonly now: () => number = Date.now) {}

  run<T>(key: string, call: () => Promise<T>): Promise<T> {
    const at = this.now();
    const held = this.entries.get(key);
    if (held && held.expiresAt > at) return held.result as Promise<T>;
    this.prune(at);
    const result = call();
    this.entries.set(key, { result, expiresAt: at + LEDGER_REPLAY_TTL_MS });
    result.catch(() => {
      if (this.entries.get(key)?.result === result) this.entries.delete(key);
    });
    return result;
  }

  private prune(at: number): void {
    for (const [key, entry] of this.entries) {
      if (
        entry.expiresAt <= at ||
        this.entries.size >= LEDGER_REPLAY_MAX_ENTRIES
      ) {
        this.entries.delete(key);
      } else {
        // Insertion order is expiry order, so the first live entry ends the sweep.
        break;
      }
    }
  }
}
