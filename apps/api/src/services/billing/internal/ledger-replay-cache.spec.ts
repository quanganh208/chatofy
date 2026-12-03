import { describe, expect, it, vi } from 'vitest';

import { LEDGER_REPLAY_TTL_MS, LedgerReplayCache } from './ledger-replay-cache';

describe('LedgerReplayCache', () => {
  it('gives a retry that arrives mid-call the first call, not a second one', async () => {
    const cache = new LedgerReplayCache();
    let finish!: (v: string) => void;
    const call = vi.fn(
      () => new Promise<string>((resolve) => (finish = resolve)),
    );
    const first = cache.run('k', call);
    const retry = cache.run('k', call);
    finish('lease-1');
    await expect(first).resolves.toBe('lease-1');
    await expect(retry).resolves.toBe('lease-1');
    expect(call).toHaveBeenCalledTimes(1);
  });

  it('forgets a call that failed, so its retry runs', async () => {
    const cache = new LedgerReplayCache();
    await expect(
      cache.run('k', () => Promise.reject(new Error('rolled back'))),
    ).rejects.toThrow();
    await Promise.resolve();
    await expect(cache.run('k', () => Promise.resolve('ok'))).resolves.toBe(
      'ok',
    );
  });

  it('runs a key again once it has expired', async () => {
    let now = 0;
    const cache = new LedgerReplayCache(() => now);
    const call = vi.fn(() => Promise.resolve(now));
    await cache.run('k', call);
    now = LEDGER_REPLAY_TTL_MS + 1;
    await cache.run('k', call);
    expect(call).toHaveBeenCalledTimes(2);
  });
});
