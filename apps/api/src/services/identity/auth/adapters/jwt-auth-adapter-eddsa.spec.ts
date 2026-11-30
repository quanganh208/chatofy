import { createHmac, generateKeyPairSync } from 'node:crypto';
import { JwtService } from '@nestjs/jwt';
import { Logger, UnauthorizedException } from '@nestjs/common';
import { CompactSign, decodeProtectedHeader } from 'jose';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { loadAccessTokenSigningKey } from '../../../../libs/auth-guard/access-token-keys';
import { verifyAccessToken } from '../../../../libs/auth-guard/verify-access-token';
import type { UsersService } from '../../users/users.service';
import { AccessTokenKeyring } from '../access-token-keyring';
import { ACCESS_TOKEN_TTL_SECONDS } from '../auth.service';
import { IdentityAccessTokenSignatures } from '../identity-access-token-signatures';
import { JwtAuthAdapter } from './jwt-auth.adapter';

const SECRET = 'a-test-secret-long-enough-for-the-schema';
const newKey = () =>
  loadAccessTokenSigningKey(
    generateKeyPairSync('ed25519')
      .privateKey.export({ format: 'der', type: 'pkcs8' })
      .toString('base64'),
  );
const b64url = (value: unknown) =>
  Buffer.from(JSON.stringify(value)).toString('base64url');
const nowSeconds = () => Math.floor(Date.now() / 1000);

describe('JwtAuthAdapter with an Ed25519 key', () => {
  const jwt = new JwtService({
    secret: SECRET,
    signOptions: { expiresIn: 60 },
  });
  const key = newKey();
  const users = {
    findAuthStateById: vi.fn(),
    findById: vi.fn(),
  };
  const adapterWith = (keyring: AccessTokenKeyring) =>
    new JwtAuthAdapter(jwt, users as unknown as UsersService, keyring);
  let adapter: JwtAuthAdapter;

  beforeEach(() => {
    users.findAuthStateById.mockResolvedValue({
      id: 'user_1',
      passwordChangedAt: null,
    });
    adapter = adapterWith(new AccessTokenKeyring(key, 'EdDSA'));
  });

  const rejects = (token: string) =>
    expect(adapter.verifyToken(token)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );

  it('signs EdDSA with the kid and the access TTL, and verifies it back', async () => {
    const token = await adapter.issueToken('user_1', { authTimeSeconds: 42 });
    expect(decodeProtectedHeader(token)).toEqual({
      alg: 'EdDSA',
      kid: key.kid,
      typ: 'JWT',
    });
    const claims = await adapter.verifyToken(token);
    expect(claims).toMatchObject({ sub: 'user_1', auth_time: 42 });
    expect(Number(claims.exp) - Number(claims.iat)).toBe(
      ACCESS_TOKEN_TTL_SECONDS,
    );
  });

  it('honours an explicit iat a second ahead, measuring exp from it', async () => {
    const iat = nowSeconds() + 1;
    const claims = await adapter.verifyToken(
      await adapter.issueToken('user_1', { issuedAtSeconds: iat }),
    );
    expect(claims.iat).toBe(iat);
    expect(claims.exp).toBe(iat + ACCESS_TOKEN_TTL_SECONDS);
  });

  it('still verifies an HS256 token under the secret (the move window)', async () => {
    await expect(
      adapter.verifyToken(await jwt.signAsync({ sub: 'user_1' })),
    ).resolves.toMatchObject({ sub: 'user_1' });
  });

  it('refuses HS384 and HS512 under the same secret', async () => {
    await rejects(await jwt.signAsync({ sub: 'u' }, { algorithm: 'HS384' }));
    await rejects(await jwt.signAsync({ sub: 'u' }, { algorithm: 'HS512' }));
  });

  it('refuses an EdDSA token relabelled HS256 and MACed with the public key', async () => {
    const claims = { sub: 'user_1', iat: nowSeconds(), exp: nowSeconds() + 60 };
    for (const secret of [
      key.publicKey.export({ format: 'pem', type: 'spki' }),
      key.publicKey.export({ format: 'der', type: 'spki' }),
      Buffer.from(key.jwk.x, 'base64url'),
    ]) {
      const input = `${b64url({ alg: 'HS256', kid: key.kid })}.${b64url(claims)}`;
      const mac = createHmac('sha256', secret)
        .update(input)
        .digest('base64url');
      await rejects(`${input}.${mac}`);
    }
  });

  it('refuses alg none', async () => {
    const claims = { sub: 'user_1', iat: nowSeconds(), exp: nowSeconds() + 60 };
    await rejects(`${b64url({ alg: 'none' })}.${b64url(claims)}.`);
  });

  it('refuses EdDSA under another key, a missing kid, or a wrong kid', async () => {
    const other = newKey();
    const sign = (header: Record<string, unknown>, k = key) =>
      new CompactSign(
        new TextEncoder().encode(
          JSON.stringify({
            sub: 'u',
            iat: nowSeconds(),
            exp: nowSeconds() + 60,
          }),
        ),
      )
        .setProtectedHeader({ alg: 'EdDSA', ...header })
        .sign(k.privateKey);
    await rejects(await sign({ kid: key.kid }, other));
    await rejects(await sign({}));
    await rejects(await sign({ kid: other.kid }, other));
  });

  it('refuses an EdDSA token without exp or iat', async () => {
    for (const claims of [
      { sub: 'u', iat: nowSeconds() },
      { sub: 'u', exp: nowSeconds() + 60 },
    ]) {
      const token = await new CompactSign(
        new TextEncoder().encode(JSON.stringify(claims)),
      )
        .setProtectedHeader({ alg: 'EdDSA', kid: key.kid })
        .sign(key.privateKey);
      await rejects(token);
    }
  });

  it('applies the expired-up-to bound to both algorithms alike', async () => {
    const signatures = new IdentityAccessTokenSignatures(
      jwt,
      new AccessTokenKeyring(key, 'EdDSA'),
    );
    const read = () =>
      Promise.resolve({ passwordChangedAt: null, sessionsRevokedAt: null });
    const opts = { expiredUpTo: { maxAgeSeconds: 3600 } };
    const iat = nowSeconds() - 1800;
    const ed = await adapter.issueToken('user_1', { issuedAtSeconds: iat });
    const hs = await jwt.signAsync({ sub: 'user_1', iat });
    for (const token of [ed, hs]) {
      await expect(
        verifyAccessToken(signatures, token, read),
      ).rejects.toThrow();
      await expect(
        verifyAccessToken(signatures, token, read, opts),
      ).resolves.toMatchObject({ sub: 'user_1' });
    }
    const old = nowSeconds() - 3601;
    for (const token of [
      await adapter.issueToken('user_1', { issuedAtSeconds: old }),
      await jwt.signAsync({ sub: 'user_1', iat: old }),
    ]) {
      await expect(
        verifyAccessToken(signatures, token, read, opts),
      ).rejects.toThrow();
    }
  });

  it('signs HS256 on rollback and still verifies EdDSA tokens already out', async () => {
    const issued = await adapter.issueToken('user_1');
    const rolledBack = adapterWith(new AccessTokenKeyring(key, 'HS256'));
    const fresh = await rolledBack.issueToken('user_1');
    expect(decodeProtectedHeader(fresh).alg).toBe('HS256');
    await expect(rolledBack.verifyToken(issued)).resolves.toMatchObject({
      sub: 'user_1',
    });
  });

  it('counts only HS256 tokens it fully accepted, and only once it signs EdDSA', async () => {
    const log = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => {});
    const counted = () =>
      log.mock.calls.filter(([m]) => String(m).includes('HS256 access token'));
    // Signing HS256 (prod before the key): every token is HS256, so silent.
    const keyless = adapterWith(new AccessTokenKeyring(null, 'HS256'));
    await keyless.verifyToken(await keyless.issueToken('user_1'));
    expect(counted()).toHaveLength(0);
    // Signing EdDSA: an expired HS256 token is refused and not counted...
    const expired = await jwt.signAsync({ sub: 'user_1' }, { expiresIn: -1 });
    await expect(adapter.verifyToken(expired)).rejects.toThrow();
    expect(counted()).toHaveLength(0);
    // ...and a live one is.
    await adapter.verifyToken(await jwt.signAsync({ sub: 'user_1' }));
    expect(counted()).toHaveLength(1);
    log.mockRestore();
  });

  it('refuses EdDSA tokens when no key is configured', async () => {
    const issued = await adapter.issueToken('user_1');
    const keyless = adapterWith(new AccessTokenKeyring(null, 'HS256'));
    await expect(keyless.verifyToken(issued)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });
});
