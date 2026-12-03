import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RedisClient } from '../../../libs/redis/redis-client.provider';
import {
  EXTENSION_CODE_TTL_SECONDS,
  ExtensionSignInCodeStore,
  extensionCodeKey,
} from './extension-sign-in-code.store';

const CHALLENGE = 'c'.repeat(43);

/**
 * An in-memory Redis with the two commands the store uses. GETDEL is modelled
 * as what it is — read and delete in one step — so "a second redeem finds
 * nothing" is a property of the store's choice of command, not of the test.
 */
function stubRedis() {
  const data = new Map<string, string>();
  const client = {
    set: vi.fn(
      async (key: string, value: string, _options: unknown): Promise<'OK'> => {
        data.set(key, value);
        return 'OK';
      },
    ),
    getDel: vi.fn(async (key: string): Promise<string | null> => {
      const value = data.get(key) ?? null;
      data.delete(key);
      return value;
    }),
  };
  return { client, data };
}

describe('ExtensionSignInCodeStore', () => {
  let redis: ReturnType<typeof stubRedis>;
  let store: ExtensionSignInCodeStore;

  beforeEach(() => {
    redis = stubRedis();
    store = new ExtensionSignInCodeStore(
      redis.client as unknown as RedisClient,
    );
  });

  it('mints a 32-byte base64url code that expires in 60 seconds', async () => {
    const before = Date.now();
    const issued = await store.issue('user_1', CHALLENGE);

    expect(issued.code).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const ttlMs = issued.expiresAt.getTime() - before;
    expect(ttlMs).toBeGreaterThanOrEqual(EXTENSION_CODE_TTL_SECONDS * 1000);
    expect(ttlMs).toBeLessThan(EXTENSION_CODE_TTL_SECONDS * 1000 + 1000);
    expect(redis.client.set.mock.calls[0]?.[2]).toEqual({
      expiration: { type: 'EX', value: EXTENSION_CODE_TTL_SECONDS },
    });
  });

  it('stores only the hash of the code', async () => {
    const issued = await store.issue('user_1', CHALLENGE);

    const [key] = [...redis.data.keys()];
    expect(key).toBe(extensionCodeKey(issued.code));
    expect(key).toMatch(/^extcode:[0-9a-f]{64}$/);
    expect(key).not.toContain(issued.code);
    expect([...redis.data.values()].join('')).not.toContain(issued.code);
  });

  it('redeems once and only once', async () => {
    const issued = await store.issue('user_1', CHALLENGE);

    await expect(store.redeem(issued.code)).resolves.toEqual({
      userId: 'user_1',
      codeChallenge: CHALLENGE,
      issuedAt: Math.floor(issued.expiresAt.getTime() / 1000) - 60,
    });
    await expect(store.redeem(issued.code)).resolves.toBeNull();
  });

  it('answers null for a code it never issued', async () => {
    await expect(store.redeem('x'.repeat(43))).resolves.toBeNull();
  });

  it('refuses an unreadable record rather than trusting it', async () => {
    redis.data.set(extensionCodeKey('bad'), '{"userId":42}');
    await expect(store.redeem('bad')).resolves.toBeNull();

    // A record without its issue time cannot be checked against a password
    // change, so it is refused rather than given the benefit of the doubt.
    redis.data.set(
      extensionCodeKey('undated'),
      JSON.stringify({ userId: 'user_1', codeChallenge: CHALLENGE }),
    );
    await expect(store.redeem('undated')).resolves.toBeNull();

    redis.data.set(extensionCodeKey('worse'), 'not json');
    await expect(store.redeem('worse')).resolves.toBeNull();
  });

  it('throws on a Redis fault instead of answering "not found"', async () => {
    redis.client.getDel.mockRejectedValueOnce(new Error('ECONNREFUSED'));
    await expect(store.redeem('x'.repeat(43))).rejects.toThrow('ECONNREFUSED');
  });
});
