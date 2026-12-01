import { UnauthorizedException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';

import { HttpIdentityClient } from './http-identity-client';
import { IdentityUnavailableError } from './identity-unavailable.error';

const identity = { caller: 'workspace' as const, token: 'w'.repeat(40) };
const answer = (status: number, data?: unknown) =>
  new Response(
    data === undefined ? '' : JSON.stringify({ success: true, data }),
    { status },
  );
const client = (fetchImpl: typeof fetch) =>
  new HttpIdentityClient({
    baseUrl: 'http://identity',
    identity,
    timeoutMs: 50,
    fetchImpl,
  });

describe('HttpIdentityClient', () => {
  it('reads the auth state, as dates', async () => {
    const at = '2026-11-30T01:02:03.000Z';
    const revoked = '2026-11-30T02:00:00.000Z';
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(
        answer(200, { passwordChangedAt: at, sessionsRevokedAt: revoked }),
      );
    await expect(client(fetchImpl).authState('u 1')).resolves.toEqual({
      passwordChangedAt: new Date(at),
      sessionsRevokedAt: new Date(revoked),
    });
    expect(fetchImpl.mock.calls[0]?.[0]).toBe(
      'http://identity/internal/identity/users/u%201/auth-state',
    );
  });

  it('reads a null state as a user who is gone', async () => {
    await expect(
      client(vi.fn().mockResolvedValue(answer(200, null))).authState('u1'),
    ).resolves.toBeNull();
  });

  it.each([
    ['a 5xx', () => Promise.resolve(answer(503))],
    ['a 403 from a misconfigured caller', () => Promise.resolve(answer(403))],
    [
      "the path gate's 404 to a bad caller token",
      () => Promise.resolve(answer(404)),
    ],
    [
      'a timeout',
      () => Promise.reject(new DOMException('timed out', 'TimeoutError')),
    ],
    [
      'an answer outside the contract',
      () => Promise.resolve(answer(200, { passwordChangedAt: 7 })),
    ],
  ])(
    'reports %s as identity being unavailable, never as a 401',
    async (_label, reply) => {
      const err = await client(vi.fn().mockImplementation(reply))
        .authState('u1')
        .catch((e: unknown) => e);
      expect(err).toBeInstanceOf(IdentityUnavailableError);
      expect(err).not.toBeInstanceOf(UnauthorizedException);
      expect((err as IdentityUnavailableError).getStatus()).toBe(503);
    },
  );

  it('looks profiles up by ids and by email', async () => {
    const profile = {
      id: 'u1',
      email: 'a@b.c',
      name: null,
      locale: 'en',
      avatarKey: null,
    };
    const fetchImpl = vi
      .fn()
      .mockImplementation(() =>
        Promise.resolve(answer(200, { users: [profile] })),
      );
    await expect(client(fetchImpl).profilesByIds(['u1'])).resolves.toEqual([
      profile,
    ]);
    await expect(client(fetchImpl).profileByEmail('a@b.c')).resolves.toEqual(
      profile,
    );
    expect(
      JSON.parse((fetchImpl.mock.calls[1]?.[1] as RequestInit).body as string),
    ).toEqual({ email: 'a@b.c' });
  });

  it('asks nothing for an empty id list', async () => {
    const fetchImpl = vi.fn();
    await expect(client(fetchImpl).profilesByIds([])).resolves.toEqual([]);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  describe('a call that gets no answer', () => {
    const timeout = () =>
      Promise.reject(new DOMException('timed out', 'TimeoutError'));
    const reset = () =>
      Promise.reject(
        new TypeError('fetch failed', {
          cause: Object.assign(new Error('other side closed'), {
            code: 'UND_ERR_SOCKET',
          }),
        }),
      );

    // One lost DNS packet costs a cross-site lookup musl's 2.5 s resend; the
    // next lookup takes ~140 ms. A second attempt is what saves the upgrade.
    it('is tried once more after a timeout, and the answer is used', async () => {
      const fetchImpl = vi
        .fn()
        .mockImplementationOnce(timeout)
        .mockResolvedValueOnce(answer(200, null));
      await expect(client(fetchImpl).authState('u1')).resolves.toBeNull();
      expect(fetchImpl).toHaveBeenCalledTimes(2);
    });

    it('is tried once more after a reset socket', async () => {
      const fetchImpl = vi
        .fn()
        .mockImplementationOnce(reset)
        .mockResolvedValueOnce(answer(200, { keys: [] }));
      await expect(client(fetchImpl).jwks()).resolves.toEqual({ keys: [] });
      expect(fetchImpl).toHaveBeenCalledTimes(2);
    });

    it('gives each attempt its own timeout signal', async () => {
      const fetchImpl = vi
        .fn()
        .mockImplementationOnce(timeout)
        .mockResolvedValueOnce(answer(200, null));
      await client(fetchImpl).authState('u1');
      const signals = fetchImpl.mock.calls.map(
        (call) => (call[1] as RequestInit).signal,
      );
      expect(signals[0]).toBeInstanceOf(AbortSignal);
      expect(signals[1]).toBeInstanceOf(AbortSignal);
      expect(signals[0]).not.toBe(signals[1]);
    });

    it('retries a lookup with the same body', async () => {
      const fetchImpl = vi
        .fn()
        .mockImplementationOnce(timeout)
        .mockResolvedValueOnce(answer(200, { users: [] }));
      await expect(client(fetchImpl).profileByEmail('a@b.c')).resolves.toBe(
        null,
      );
      const bodies = fetchImpl.mock.calls.map((call): unknown =>
        JSON.parse((call[1] as RequestInit).body as string),
      );
      expect(bodies).toEqual([{ email: 'a@b.c' }, { email: 'a@b.c' }]);
    });

    it('is identity being unavailable after two, and is not tried a third time', async () => {
      const fetchImpl = vi.fn().mockImplementation(timeout);
      const err = await client(fetchImpl)
        .authState('u1')
        .catch((e: unknown) => e);
      expect(err).toBeInstanceOf(IdentityUnavailableError);
      expect(fetchImpl).toHaveBeenCalledTimes(2);
    });

    it('does not retry an answer, even a 5xx', async () => {
      const fetchImpl = vi.fn().mockResolvedValue(answer(503));
      await expect(client(fetchImpl).authState('u1')).rejects.toBeInstanceOf(
        IdentityUnavailableError,
      );
      expect(fetchImpl).toHaveBeenCalledTimes(1);
    });
  });
});
