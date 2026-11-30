import { describe, expect, it, vi } from 'vitest';

import { LedgerUnavailableError } from './credit-ledger-client.port';
import { HttpCreditLedger, USER_TOKEN_HEADER } from './http-credit-ledger';
import { requestCredential } from './request-credential';

const identity = {
  caller: 'realtime-translate' as const,
  token: 'r'.repeat(40),
};
const ok = (data: unknown) =>
  new Response(JSON.stringify({ success: true, data }), { status: 200 });
const timeout = () =>
  Promise.reject(new DOMException('timed out', 'TimeoutError'));
const ledger = (fetchImpl: typeof fetch) =>
  new HttpCreditLedger({
    baseUrl: 'http://billing',
    identity,
    timeoutMs: 50,
    fetchImpl,
  });
const bodyOf = (fetchImpl: ReturnType<typeof vi.fn>, call: number) =>
  JSON.parse(
    (fetchImpl.mock.calls[call]?.[1] as RequestInit).body as string,
  ) as Record<string, unknown>;
const lease = {
  state: 'ok',
  leaseId: 'l1',
  held: 60,
  consumed: 0,
  granted: 60,
  available: 100,
};

describe('HttpCreditLedger', () => {
  it('retries an open-lease that got no answer once, under the SAME idempotency key', async () => {
    const fetchImpl = vi
      .fn()
      .mockImplementationOnce(timeout)
      .mockResolvedValueOnce(ok(lease));
    await expect(ledger(fetchImpl).openLease('u1', 60)).resolves.toEqual(lease);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(bodyOf(fetchImpl, 0).idempotencyKey).toEqual(expect.any(String));
    expect(bodyOf(fetchImpl, 1).idempotencyKey).toBe(
      bodyOf(fetchImpl, 0).idempotencyKey,
    );
  });

  it('mints a fresh key for each logical call', async () => {
    const fetchImpl = vi
      .fn()
      .mockImplementation(() => Promise.resolve(ok(lease)));
    await ledger(fetchImpl).extendLease('l1', 60);
    await ledger(fetchImpl).extendLease('l1', 60);
    expect(bodyOf(fetchImpl, 1).idempotencyKey).not.toBe(
      bodyOf(fetchImpl, 0).idempotencyKey,
    );
  });

  it('reports no answer after its retry as the ledger being unavailable', async () => {
    const fetchImpl = vi.fn().mockImplementation(timeout);
    await expect(ledger(fetchImpl).openLease('u1', 60)).rejects.toBeInstanceOf(
      LedgerUnavailableError,
    );
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('never retries a close, which carries no key', async () => {
    const fetchImpl = vi.fn().mockImplementation(timeout);
    await expect(ledger(fetchImpl).closeLease('l1')).rejects.toBeInstanceOf(
      LedgerUnavailableError,
    );
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('maps a 5xx to LedgerUnavailableError and a 400 to the RangeError the ledger throws', async () => {
    const fail = (status: number) =>
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            success: false,
            error: { code: 'X', message: 'amount' },
          }),
          { status },
        ),
      );
    await expect(ledger(fail(503)).balance('u1')).rejects.toBeInstanceOf(
      LedgerUnavailableError,
    );
    await expect(
      ledger(fail(400)).debit({
        userId: 'u1',
        amount: 1,
        idempotencyKey: 'k'.repeat(10),
      }),
    ).rejects.toBeInstanceOf(RangeError);
  });

  it('reports a refused caller as a fault, not a refusal the meter acts on', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(new Response('{}', { status: 403 }));
    const err = await ledger(fetchImpl)
      .openLease('u1', 60)
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Error);
    expect(err).not.toBeInstanceOf(LedgerUnavailableError);
  });

  it('forwards the acting user token on debit and open-lease, and only there', async () => {
    const fetchImpl = vi
      .fn()
      .mockImplementation(() => Promise.resolve(ok(lease)));
    await requestCredential.run({ accessToken: 'user-token' }, async () => {
      await ledger(fetchImpl).openLease('u1', 60);
      await ledger(fetchImpl).extendLease('l1', 60);
    });
    const headers = (call: number) =>
      (fetchImpl.mock.calls[call]?.[1] as RequestInit).headers as Record<
        string,
        string
      >;
    expect(headers(0)[USER_TOKEN_HEADER]).toBe('user-token');
    expect(headers(1)[USER_TOKEN_HEADER]).toBeUndefined();
  });

  it('turns the balance reset instant back into a Date', async () => {
    const balance = {
      available: 1,
      held: 0,
      planSeconds: 1,
      topupSeconds: 0,
      planResetsAt: '2026-12-01T00:00:00.000Z',
      plan: 'free',
      proSource: null,
    };
    const got = await ledger(vi.fn().mockResolvedValue(ok(balance))).balance(
      'u1',
    );
    expect(got.planResetsAt).toEqual(new Date(balance.planResetsAt));
  });
});
