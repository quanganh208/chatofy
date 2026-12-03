import { generateKeyPairSync } from 'node:crypto';
import { JwtService } from '@nestjs/jwt';
import {
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { CompactSign } from 'jose';
import { describe, expect, it, vi } from 'vitest';

import { loadAccessTokenSigningKey } from '../auth-guard/access-token-keys';
import { IdentityUnavailableError } from './identity-unavailable.error';
import type { IdentityClientPort } from './identity-client.port';
import {
  JWKS_COLD_RETRY_MS,
  JWKS_REFRESH_MS,
  JWKS_UNKNOWN_KID_COOLDOWN_MS,
  JwksKeyCache,
} from './jwks-key-cache';
import { UserTokenVerifier } from './user-token-verifier';

const newKey = () =>
  loadAccessTokenSigningKey(
    generateKeyPairSync('ed25519')
      .privateKey.export({ format: 'der', type: 'pkcs8' })
      .toString('base64'),
  );

function clock(start = 1_000_000) {
  let t = start;
  return { now: () => t, advance: (ms: number) => (t += ms) };
}

describe('JwksKeyCache', () => {
  const key = newKey();

  it('reads once and serves the key by kid', async () => {
    const source = vi.fn().mockResolvedValue({ keys: [key.jwk] });
    const cache = new JwksKeyCache(source);
    expect(await cache.keyFor(key.kid)).toBe(
      (await cache.keyFor(key.kid)) ?? 'missing',
    );
    expect(source).toHaveBeenCalledTimes(1);
  });

  it('is an outage, not a refusal, when nothing can be read', async () => {
    const cache = new JwksKeyCache(() => Promise.reject(new Error('refused')));
    await expect(cache.keyFor(key.kid)).rejects.toBeInstanceOf(
      IdentityUnavailableError,
    );
  });

  it('remembers a failed cold read for 2 s instead of asking identity per request', async () => {
    const c = clock();
    const source = vi.fn().mockRejectedValue(new Error('refused'));
    const cache = new JwksKeyCache(source, c.now);
    for (let i = 0; i < 3; i += 1) {
      await expect(cache.keyFor(key.kid)).rejects.toBeInstanceOf(
        IdentityUnavailableError,
      );
    }
    expect(source).toHaveBeenCalledTimes(1);
    c.advance(JWKS_COLD_RETRY_MS);
    source.mockResolvedValue({ keys: [key.jwk] });
    expect(await cache.keyFor(key.kid)).not.toBeNull();
    expect(source).toHaveBeenCalledTimes(2);
  });

  it('reads an EMPTY key set as an outage too', async () => {
    const cache = new JwksKeyCache(() => Promise.resolve({ keys: [] }));
    await expect(cache.keyFor(key.kid)).rejects.toBeInstanceOf(
      IdentityUnavailableError,
    );
  });

  it('skips an entry that does not import', async () => {
    const cache = new JwksKeyCache(() =>
      Promise.resolve({ keys: [{ ...key.jwk, kid: 'forged' }, key.jwk] }),
    );
    expect(await cache.keyFor('forged')).toBeNull();
    expect(await cache.keyFor(key.kid)).not.toBeNull();
  });

  it('keeps serving held keys when a refresh fails, retrying at most every 30 s', async () => {
    const c = clock();
    const source = vi.fn().mockResolvedValueOnce({ keys: [key.jwk] });
    const cache = new JwksKeyCache(source, c.now);
    await cache.keyFor(key.kid);
    source.mockRejectedValue(new Error('down'));
    c.advance(JWKS_REFRESH_MS);
    expect(await cache.keyFor(key.kid)).not.toBeNull();
    expect(await cache.keyFor(key.kid)).not.toBeNull();
    expect(source).toHaveBeenCalledTimes(2);
    c.advance(JWKS_UNKNOWN_KID_COOLDOWN_MS);
    expect(await cache.keyFor(key.kid)).not.toBeNull();
    expect(source).toHaveBeenCalledTimes(3);
  });

  it('re-reads once for an unknown kid, shared by concurrent callers', async () => {
    const rotated = newKey();
    const source = vi
      .fn()
      .mockResolvedValueOnce({ keys: [key.jwk] })
      .mockResolvedValue({ keys: [key.jwk, rotated.jwk] });
    const c = clock();
    const cache = new JwksKeyCache(source, c.now);
    await cache.keyFor(key.kid);
    c.advance(JWKS_UNKNOWN_KID_COOLDOWN_MS);
    const found = await Promise.all(
      Array.from({ length: 5 }, () => cache.keyFor(rotated.kid)),
    );
    expect(found.every((k) => k !== null)).toBe(true);
    expect(source).toHaveBeenCalledTimes(2);
  });

  it('answers an unknown kid as an outage when the re-read fails', async () => {
    const c = clock();
    const source = vi.fn().mockResolvedValueOnce({ keys: [key.jwk] });
    const cache = new JwksKeyCache(source, c.now);
    await cache.keyFor(key.kid);
    source.mockRejectedValue(new Error('down'));
    c.advance(JWKS_UNKNOWN_KID_COOLDOWN_MS);
    await expect(cache.keyFor('new-kid')).rejects.toBeInstanceOf(
      IdentityUnavailableError,
    );
    // The key already held is still served.
    expect(await cache.keyFor(key.kid)).not.toBeNull();
  });

  it('does not re-read for unknown kids inside the cooldown', async () => {
    const source = vi.fn().mockResolvedValue({ keys: [key.jwk] });
    const c = clock();
    const cache = new JwksKeyCache(source, c.now);
    await cache.keyFor(key.kid);
    c.advance(JWKS_UNKNOWN_KID_COOLDOWN_MS);
    expect(await cache.keyFor('nope-1')).toBeNull();
    expect(await cache.keyFor('nope-2')).toBeNull();
    expect(source).toHaveBeenCalledTimes(2);
  });
});

describe('UserTokenVerifier (a split service)', () => {
  const key = newKey();
  const identity = {
    authState: vi.fn().mockResolvedValue({ passwordChangedAt: null }),
  } as unknown as IdentityClientPort;
  const now = () => Math.floor(Date.now() / 1000);
  const edToken = (sub = 'user_1') =>
    new CompactSign(
      new TextEncoder().encode(
        JSON.stringify({ sub, iat: now(), exp: now() + 60 }),
      ),
    )
      .setProtectedHeader({ alg: 'EdDSA', kid: key.kid })
      .sign(key.privateKey);

  it('verifies an EdDSA token against identity’s published key', async () => {
    const verifier = new UserTokenVerifier(
      new JwksKeyCache(() => Promise.resolve({ keys: [key.jwk] })),
      identity,
    );
    await expect(verifier.verify(await edToken())).resolves.toMatchObject({
      sub: 'user_1',
    });
  });

  it('refuses any HS256 token: it holds no secret to check one', async () => {
    const verifier = new UserTokenVerifier(
      new JwksKeyCache(() => Promise.resolve({ keys: [key.jwk] })),
      identity,
    );
    const hs = await new JwtService({
      secret: 'a-test-secret-long-enough-for-the-schema',
    }).signAsync({ sub: 'user_1' }, { expiresIn: 60 });
    await expect(verifier.verify(hs)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('answers 503, never 401, while identity’s keys cannot be read', async () => {
    const verifier = new UserTokenVerifier(
      new JwksKeyCache(() => Promise.reject(new Error('down'))),
      identity,
    );
    const err = await verifier.verify(await edToken()).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ServiceUnavailableException);
    expect(err).not.toBeInstanceOf(UnauthorizedException);
  });
});
