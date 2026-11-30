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
});
