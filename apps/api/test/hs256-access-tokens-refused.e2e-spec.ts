import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { WsAdapter } from '@nestjs/platform-ws';
import { JwtService } from '@nestjs/jwt';
import http from 'node:http';
import { randomBytes } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { WS_SUBPROTOCOL } from '@chatofy/types';
import { decodeProtectedHeader } from 'jose';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { USER_REPOSITORY } from '../src/services/identity/users/interfaces/user-repository.interface';
import { AiProvidersFactory } from '../src/libs/ai-provider-registry/ai-providers.factory';
import { PurposeTokenService } from '../src/services/identity/auth/purpose-token';
import { CREDIT_LEDGER } from '../src/services/billing/credits/credit-ledger.port';
import { InMemoryUserRepository } from './utils/in-memory-user.repository';
import { InMemoryCreditLedger } from './utils/in-memory-credit-ledger';
import { registerAndLogin, type Identity } from './utils/auth-fixture';
import { withDatabaseStubs } from './utils/database-client-stubs';

/**
 * Access tokens are EdDSA only. `AUTH_JWT_SECRET` still exists, but only as
 * the root the purpose-token keys derive from — so an access token MACed with
 * it directly (what the API itself issued before EdDSA) must be refused on
 * every way in: the HTTP guard and both socket upgrades. Purpose tokens,
 * signed under keys derived from the same secret, keep working.
 */

/** HTTP status of one raw upgrade attempt: 101 accepted, 401 refused. */
function upgradeStatus(
  port: number,
  path: string,
  token: string,
): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = http.request({
      port,
      path,
      headers: {
        Connection: 'Upgrade',
        Upgrade: 'websocket',
        'Sec-WebSocket-Version': '13',
        'Sec-WebSocket-Key': randomBytes(16).toString('base64'),
        'Sec-WebSocket-Protocol': `${WS_SUBPROTOCOL}, ${token}`,
      },
    });
    req.on('upgrade', (res, socket) => {
      socket.destroy();
      resolve(res.statusCode ?? 101);
    });
    req.on('response', (res) => {
      res.resume();
      resolve(res.statusCode ?? 0);
    });
    req.on('error', reject);
    req.end();
  });
}

describe('HS256 access tokens (e2e)', () => {
  let app: INestApplication<http.Server>;
  let port: number;
  let user: Identity;
  /** An access-token-shaped HS256 token under AUTH_JWT_SECRET, for `user`. */
  let hs256: string;

  beforeAll(async () => {
    const moduleFixture = await withDatabaseStubs(
      Test.createTestingModule({ imports: [AppModule] }),
    )
      .overrideProvider(USER_REPOSITORY)
      .useValue(new InMemoryUserRepository())
      .overrideProvider(AiProvidersFactory)
      .useValue({ makeProviders: () => ({}) })
      .overrideProvider(CREDIT_LEDGER)
      .useValue(new InMemoryCreditLedger())
      .compile();
    app = moduleFixture.createNestApplication();
    app.useWebSocketAdapter(new WsAdapter(app));
    await app.listen(0);
    port = (app.getHttpServer().address() as AddressInfo).port;
    user = await registerAndLogin(app);

    const secret = process.env.AUTH_JWT_SECRET;
    if (!secret) throw new Error('setup-env.ts sets AUTH_JWT_SECRET');
    const now = Math.floor(Date.now() / 1000);
    hs256 = new JwtService({ secret }).sign({
      sub: user.userId,
      iat: now,
      exp: now + 15 * 60,
    });
  });

  afterAll(async () => {
    await app?.close();
  });

  it('issues EdDSA access tokens with a kid', () => {
    const header = decodeProtectedHeader(user.accessToken);
    expect(header.alg).toBe('EdDSA');
    expect(header.kid).toEqual(expect.any(String));
    expect(decodeProtectedHeader(hs256).alg).toBe('HS256');
  });

  it('refuses an HS256 token on HTTP with 401, and accepts the real one', async () => {
    await request(app.getHttpServer())
      .get('/auth/me')
      .set('authorization', `Bearer ${hs256}`)
      .expect(401);
    await request(app.getHttpServer())
      .get('/auth/me')
      .set('authorization', user.bearer)
      .expect(200);
  });

  it.each(['/ws/translate', '/ws/conference'])(
    'refuses an HS256 token at the %s upgrade, and accepts the real one',
    async (path) => {
      expect(await upgradeStatus(port, path, hs256)).toBe(401);
      expect(await upgradeStatus(port, path, user.accessToken)).toBe(101);
    },
  );

  it('still honours a purpose token derived from the same secret', async () => {
    const reader = await registerAndLogin(app);
    const credentials = await app
      .get<InMemoryUserRepository>(USER_REPOSITORY)
      .findCredentialsById(reader.userId);
    const reset = await app
      .get(PurposeTokenService)
      .issuePasswordReset(reader.userId, credentials!.passwordHash);

    // A purpose token is not an access token, whatever it is signed with.
    await request(app.getHttpServer())
      .get('/auth/me')
      .set('authorization', `Bearer ${reset}`)
      .expect(401);

    await request(app.getHttpServer())
      .post('/auth/reset-password')
      .send({ token: reset, password: 'a-password-set-by-reset' })
      .expect(200);
    await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: reader.email, password: 'a-password-set-by-reset' })
      .expect(200);
  });
});
