import { createHash, randomBytes } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { CodedHttpException } from '../../../libs/common/exceptions/coded-http.exception';
import { PRIMARY_SIGN_IN_MAX_AGE_SECONDS } from '../../../libs/auth-guard/primary-sign-in-freshness';
import type { AuthSession } from '@chatofy/types';
import type { RedisClient } from '../../../libs/redis/redis-client.provider';
import type { UsersService } from '../users/users.service';
import type { AuthService } from './auth.service';
import { record } from './auth-flow.harness';
import {
  ExtensionSignInCodeStore,
  extensionCodeKey,
} from './extension-sign-in-code.store';
import { ExtensionSignInService } from './extension-sign-in.service';

const verifier = () => randomBytes(32).toString('base64url');
/** An `auth_time` from a primary sign-in that just happened. */
const fresh = () => Math.floor(Date.now() / 1000);
const challengeOf = (v: string) =>
  createHash('sha256').update(v).digest('base64url');

const SESSION: AuthSession = {
  user: {
    id: 'user_1',
    email: 'a@b.com',
    name: 'A',
    locale: 'en',
    avatarUrl: null,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  token: {
    accessToken: 'signed.jwt.value',
    refreshToken: 'refresh_1',
    expiresAt: '2026-01-01T00:15:00.000Z',
  },
};

/**
 * A real store over an in-memory Redis whose clock the test controls, so
 * expiry, one-time use and "a wrong verifier burns the code" are exercised
 * through the same code path production runs.
 */
function memoryRedis() {
  const data = new Map<string, { value: string; expiresAt: number }>();
  let now = 0;
  const client = {
    set: vi.fn(
      async (
        key: string,
        value: string,
        options: { expiration: { value: number } },
      ) => {
        data.set(key, {
          value,
          expiresAt: now + options.expiration.value * 1000,
        });
        return 'OK';
      },
    ),
    getDel: vi.fn(async (key: string) => {
      const entry = data.get(key);
      data.delete(key);
      return entry && entry.expiresAt > now ? entry.value : null;
    }),
  };
  return {
    client,
    data,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

describe('ExtensionSignInService', () => {
  let redis: ReturnType<typeof memoryRedis>;
  let users: {
    findById: ReturnType<typeof vi.fn>;
    findAuthStateById: ReturnType<typeof vi.fn>;
  };
  let auth: { sessionFor: ReturnType<typeof vi.fn> };
  let service: ExtensionSignInService;

  beforeEach(() => {
    redis = memoryRedis();
    users = {
      findById: vi.fn().mockResolvedValue(record()),
      findAuthStateById: vi
        .fn()
        .mockResolvedValue({ id: 'user_1', passwordChangedAt: null }),
    };
    auth = { sessionFor: vi.fn().mockResolvedValue(SESSION) };
    service = new ExtensionSignInService(
      new ExtensionSignInCodeStore(redis.client as unknown as RedisClient),
      users as unknown as UsersService,
      auth as unknown as AuthService,
    );
  });

  it('trades a code and its verifier for a fresh session', async () => {
    const v = verifier();
    const issued = await service.issueCode('user_1', fresh(), challengeOf(v));

    expect(issued.code).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(new Date(issued.expiresAt).toISOString()).toBe(issued.expiresAt);

    await expect(service.redeem(issued.code, v)).resolves.toBe(SESSION);
    expect(users.findById).toHaveBeenCalledWith('user_1');
    expect(auth.sessionFor).toHaveBeenCalledWith(record());
  });

  describe('the recent primary sign-in gate', () => {
    const nowSeconds = () => Math.floor(Date.now() / 1000);

    async function refusal(authTime: number | undefined) {
      const err: unknown = await service
        .issueCode('user_1', authTime, challengeOf(verifier()))
        .then(
          () => undefined,
          (e: unknown) => e,
        );
      return err;
    }

    it('mints for a sign-in right at the edge of the window', async () => {
      const issued = await service.issueCode(
        'user_1',
        nowSeconds() - PRIMARY_SIGN_IN_MAX_AGE_SECONDS + 5,
        challengeOf(verifier()),
      );
      expect(issued.code).toMatch(/^[A-Za-z0-9_-]{43}$/);
    });

    it('mints for a password-change stamp a second ahead of the clock', async () => {
      await expect(
        service.issueCode('user_1', nowSeconds() + 1, challengeOf(verifier())),
      ).resolves.toHaveProperty('code');
    });

    it.each([
      [
        'older than the window',
        () => nowSeconds() - PRIMARY_SIGN_IN_MAX_AGE_SECONDS - 1,
      ],
      [
        'missing (an extension session, or a token minted before the claim)',
        () => undefined,
      ],
    ])(
      'answers 403 REAUTH_REQUIRED, never 401, for a sign-in %s',
      async (_label, authTime) => {
        const err = await refusal(authTime());
        expect(err).toBeInstanceOf(CodedHttpException);
        expect((err as CodedHttpException).code).toBe('REAUTH_REQUIRED');
        expect((err as CodedHttpException).getStatus()).toBe(403);
        // Refused before the store: nothing was minted that could be redeemed.
        expect(redis.client.set).not.toHaveBeenCalled();
      },
    );
  });

  it('mints the extension family with no primary sign-in of its own', async () => {
    const v = verifier();
    const { code } = await service.issueCode('user_1', fresh(), challengeOf(v));
    await service.redeem(code, v);
    // Called with the user alone: no `authTimeSeconds`, so the extension's
    // session can never approve another extension.
    expect(auth.sessionFor).toHaveBeenCalledWith(record());
    expect(auth.sessionFor.mock.calls[0]).toHaveLength(1);
  });

  it('refuses a code that was already used', async () => {
    const v = verifier();
    const { code } = await service.issueCode('user_1', fresh(), challengeOf(v));
    await service.redeem(code, v);

    await expect(service.redeem(code, v)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(auth.sessionFor).toHaveBeenCalledTimes(1);
  });

  it('refuses a wrong verifier AND burns the code', async () => {
    const v = verifier();
    const { code } = await service.issueCode('user_1', fresh(), challengeOf(v));

    await expect(service.redeem(code, verifier())).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    // The right verifier no longer helps: the first attempt spent the code.
    await expect(service.redeem(code, v)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(redis.data.size).toBe(0);
    expect(auth.sessionFor).not.toHaveBeenCalled();
  });

  it('refuses a code after its 60 seconds are up', async () => {
    const v = verifier();
    const { code } = await service.issueCode('user_1', fresh(), challengeOf(v));
    redis.advance(60_001);

    await expect(service.redeem(code, v)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('refuses a code it never issued', async () => {
    await expect(service.redeem(verifier(), verifier())).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('refuses when the account is gone by redemption time', async () => {
    const v = verifier();
    const { code } = await service.issueCode('user_1', fresh(), challengeOf(v));
    users.findById.mockResolvedValueOnce(null);

    await expect(service.redeem(code, v)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(auth.sessionFor).not.toHaveBeenCalled();
  });

  describe('after a password change', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it('refuses a code minted before the change, with the same message', async () => {
      vi.useFakeTimers({ now: new Date('2026-11-28T10:00:00.000Z') });
      const v = verifier();
      const { code } = await service.issueCode(
        'user_1',
        fresh(),
        challengeOf(v),
      );
      users.findAuthStateById.mockResolvedValue({
        id: 'user_1',
        passwordChangedAt: new Date('2026-11-28T10:00:10.000Z'),
      });

      const refused = await service.redeem(code, v).catch((e: unknown) => e);
      expect(refused).toBeInstanceOf(UnauthorizedException);
      const unknownCode = await service
        .redeem(verifier(), v)
        .catch((e: unknown) => e);
      expect((refused as Error).message).toBe((unknownCode as Error).message);
      expect(auth.sessionFor).not.toHaveBeenCalled();
    });

    it('refuses a code minted inside the same second as the change', async () => {
      vi.useFakeTimers({ now: new Date('2026-11-28T10:00:00.400Z') });
      const v = verifier();
      const { code } = await service.issueCode(
        'user_1',
        fresh(),
        challengeOf(v),
      );
      // Writers ceil the stamp to the next whole second.
      users.findAuthStateById.mockResolvedValue({
        id: 'user_1',
        passwordChangedAt: new Date('2026-11-28T10:00:01.000Z'),
      });

      await expect(service.redeem(code, v)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    });

    it('refuses a code minted before a sessions revoke (refresh-token reuse)', async () => {
      // A thief's access token can mint a code; redeeming it after the reuse
      // was caught must not yield a fresh 30-day family.
      vi.useFakeTimers({ now: new Date('2026-11-28T10:00:00.000Z') });
      const v = verifier();
      const { code } = await service.issueCode(
        'user_1',
        fresh(),
        challengeOf(v),
      );
      users.findAuthStateById.mockResolvedValue({
        id: 'user_1',
        passwordChangedAt: null,
        sessionsRevokedAt: new Date('2026-11-28T10:00:05.000Z'),
      });

      await expect(service.redeem(code, v)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(auth.sessionFor).not.toHaveBeenCalled();
    });

    it('accepts a code minted after the change', async () => {
      vi.useFakeTimers({ now: new Date('2026-11-28T10:00:30.000Z') });
      users.findAuthStateById.mockResolvedValue({
        id: 'user_1',
        passwordChangedAt: new Date('2026-11-28T10:00:10.000Z'),
      });
      const v = verifier();
      const { code } = await service.issueCode(
        'user_1',
        fresh(),
        challengeOf(v),
      );

      await expect(service.redeem(code, v)).resolves.toBe(SESSION);
    });

    it('refuses when the account has no auth state any more', async () => {
      const v = verifier();
      const { code } = await service.issueCode(
        'user_1',
        fresh(),
        challengeOf(v),
      );
      users.findAuthStateById.mockResolvedValueOnce(null);

      await expect(service.redeem(code, v)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(auth.sessionFor).not.toHaveBeenCalled();
    });
  });

  it('gives every refusal the same message', async () => {
    const v = verifier();
    const { code } = await service.issueCode('user_1', fresh(), challengeOf(v));
    const messages = await Promise.all([
      service.redeem(code, verifier()).catch((e: Error) => e.message),
      service.redeem(code, v).catch((e: Error) => e.message),
      service.redeem(verifier(), v).catch((e: Error) => e.message),
    ]);
    expect(new Set(messages).size).toBe(1);
  });

  it('answers 503, never 401, when Redis is down on redeem', async () => {
    redis.client.getDel.mockRejectedValueOnce(new Error('ECONNREFUSED'));
    await expect(service.redeem(verifier(), verifier())).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('answers 503 when Redis is down on issue', async () => {
    redis.client.set.mockRejectedValueOnce(new Error('ECONNREFUSED'));
    await expect(
      service.issueCode('user_1', fresh(), challengeOf(verifier())),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('answers 503 when the session cannot be minted', async () => {
    const v = verifier();
    const { code } = await service.issueCode('user_1', fresh(), challengeOf(v));
    auth.sessionFor.mockRejectedValueOnce(new Error('ECONNREFUSED'));

    await expect(service.redeem(code, v)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('keeps the code out of Redis keys', async () => {
    const { code } = await service.issueCode(
      'user_1',
      fresh(),
      challengeOf(verifier()),
    );
    expect([...redis.data.keys()]).toEqual([extensionCodeKey(code)]);
  });
});
