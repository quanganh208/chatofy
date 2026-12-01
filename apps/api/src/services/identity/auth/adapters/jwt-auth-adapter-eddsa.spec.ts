import { createHmac, generateKeyPairSync } from 'node:crypto';
import { JwtService } from '@nestjs/jwt';
import { UnauthorizedException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { CompactSign, decodeProtectedHeader } from 'jose';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { loadAccessTokenSigningKey } from '../../../../libs/auth-guard/access-token-keys';
import type { Env } from '../../../../libs/common/config/env.schema';
import type { UsersService } from '../../users/users.service';
import { AccessTokenKeyring } from '../access-token-keyring';
import { ACCESS_TOKEN_TTL_SECONDS } from '../auth.service';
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
  // What an access token signed with the purpose-token secret would look
  // like, if anything still accepted one: HS256 under AUTH_JWT_SECRET.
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
    new JwtAuthAdapter(users as unknown as UsersService, keyring);
  let adapter: JwtAuthAdapter;

  beforeEach(() => {
    users.findAuthStateById.mockResolvedValue({
      id: 'user_1',
      passwordChangedAt: null,
    });
    adapter = adapterWith(new AccessTokenKeyring(key));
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

  it('refuses an HS256 token signed with AUTH_JWT_SECRET', async () => {
    await rejects(await jwt.signAsync({ sub: 'user_1' }));
    // Even one naming identity's own kid in its header.
    await rejects(
      await jwt.signAsync(
        { sub: 'user_1' },
        { header: { alg: 'HS256', kid: key.kid } },
      ),
    );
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
});

describe('AccessTokenKeyring.fromConfig', () => {
  const configWith = (values: Partial<Env>) =>
    ({
      get: (name: keyof Env) => values[name],
    }) as unknown as ConfigService<Env, true>;

  it('stops the boot without a private key: there is no other algorithm', () => {
    expect(() => AccessTokenKeyring.fromConfig(configWith({}))).toThrow(
      /AUTH_JWT_PRIVATE_KEY must be set/,
    );
  });

  it('loads the configured key', () => {
    const raw = generateKeyPairSync('ed25519')
      .privateKey.export({ format: 'der', type: 'pkcs8' })
      .toString('base64');
    const keyring = AccessTokenKeyring.fromConfig(
      configWith({ AUTH_JWT_PRIVATE_KEY: raw }),
    );
    expect(keyring.signingKey.kid).toBe(loadAccessTokenSigningKey(raw).kid);
  });
});
