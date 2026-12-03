import { createHash, randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { WsAdapter } from '@nestjs/platform-ws';
import request from 'supertest';
import { App } from 'supertest/types';
import { authSessionSchema, extensionCodeSchema } from '@chatofy/types';
import { AppModule } from '../src/app.module';
import { USER_REPOSITORY } from '../src/services/identity/users/interfaces/user-repository.interface';
import { CREDIT_LEDGER } from '../src/services/billing/credits/credit-ledger.port';
import { InMemoryUserRepository } from './utils/in-memory-user.repository';
import { InMemoryCreditLedger } from './utils/in-memory-credit-ledger';
import { registerAndLogin, type Identity } from './utils/auth-fixture';
import { PRIMARY_SIGN_IN_MAX_AGE_SECONDS } from '../src/libs/auth-guard/primary-sign-in-freshness';
import {
  AUTH_ADAPTER,
  type AuthAdapter,
} from '../src/libs/auth-guard/auth-adapter.interface';
import { errorBody, successBody } from './utils/response-body';
import { withDatabaseStubs } from './utils/database-client-stubs';

const verifier = () => randomBytes(32).toString('base64url');
const challengeOf = (v: string) =>
  createHash('sha256').update(v).digest('base64url');

/**
 * The extension sign-in exchange over HTTP, against a live Redis.
 *
 * The unit specs cover the flow over an in-memory stand-in; this suite is what
 * proves the real commands — `SET … EX` and an atomic `GETDEL` — behave as the
 * store assumes, and that the routes are guarded, validated and enveloped the
 * way clients will see them.
 */
describe('Extension sign-in (e2e)', () => {
  let app: INestApplication<App>;
  let identity: Identity;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await withDatabaseStubs(
      Test.createTestingModule({
        imports: [AppModule],
      }),
    )
      .overrideProvider(USER_REPOSITORY)
      .useValue(new InMemoryUserRepository())
      .overrideProvider(CREDIT_LEDGER)
      .useValue(new InMemoryCreditLedger())
      .compile();

    app = moduleFixture.createNestApplication();
    // AppModule registers WebSocket gateways, which need this adapter to boot.
    app.useWebSocketAdapter(new WsAdapter(app));
    await app.init();
    identity = await registerAndLogin(app);
  });

  afterAll(async () => {
    await app.close();
  });

  const issueAs = (bearer: string, codeChallenge: string) =>
    request(app.getHttpServer())
      .post('/auth/extension/code')
      .set('Authorization', bearer)
      .send({ codeChallenge });

  const issue = (codeChallenge: string) =>
    issueAs(identity.bearer, codeChallenge);

  const redeem = (code: string, codeVerifier: string) =>
    request(app.getHttpServer())
      .post('/auth/extension/token')
      .send({ code, codeVerifier });

  it('trades a code and its verifier for a session, once', async () => {
    const v = verifier();
    const issued = successBody(
      await issue(challengeOf(v)).expect(200),
      extensionCodeSchema,
    ).data;
    expect(Date.parse(issued.expiresAt)).toBeGreaterThan(Date.now());

    const session = successBody(
      await redeem(issued.code, v).expect(200),
      authSessionSchema,
    ).data;
    expect(session.user.id).toBe(identity.userId);
    expect(session.token.refreshToken).toEqual(expect.any(String));

    // The minted access token really works.
    await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${session.token.accessToken}`)
      .expect(200);

    // And the code is spent.
    expect(errorBody(await redeem(issued.code, v).expect(401)).success).toBe(
      false,
    );
  });

  it('burns the code on a wrong verifier', async () => {
    const v = verifier();
    const { code } = successBody(
      await issue(challengeOf(v)).expect(200),
      extensionCodeSchema,
    ).data;

    const wrong = errorBody(await redeem(code, verifier()).expect(401));
    const after = errorBody(await redeem(code, v).expect(401));
    // One message for every refusal.
    expect(after.error.message).toBe(wrong.error.message);
  });

  describe('the recent primary sign-in gate', () => {
    /**
     * A token signed with the API's own key, the way a renewal of an older
     * session would arrive. Minted through the adapter on purpose: the claim's
     * VALUE is the variable here, and no route mints a ten-minute-old sign-in
     * on demand.
     */
    const signed = async (claims: { auth_time?: number }) => {
      const adapter = app.get<AuthAdapter>(AUTH_ADAPTER);
      if (!adapter.issueToken) throw new Error('this app cannot issue tokens');
      const token = await adapter.issueToken(identity.userId, {
        ...(claims.auth_time === undefined
          ? {}
          : { authTimeSeconds: claims.auth_time }),
      });
      return `Bearer ${token}`;
    };

    const expectReauth = async (res: request.Response) => {
      const body = errorBody(res);
      expect(res.status).toBe(403);
      expect(body.error.code).toBe('REAUTH_REQUIRED');
    };

    it('refuses a sign-in older than the window with 403 REAUTH_REQUIRED', async () => {
      const stale =
        Math.floor(Date.now() / 1000) - PRIMARY_SIGN_IN_MAX_AGE_SECONDS - 5;
      await expectReauth(
        await issueAs(
          await signed({ auth_time: stale }),
          challengeOf(verifier()),
        ),
      );
    });

    it('refuses a token with no auth_time, as every pre-gate token is', async () => {
      await expectReauth(
        await issueAs(await signed({}), challengeOf(verifier())),
      );
    });

    it('refuses the extension session itself, so it cannot approve another', async () => {
      const v = verifier();
      const { code } = successBody(
        await issue(challengeOf(v)).expect(200),
        extensionCodeSchema,
      ).data;
      const session = successBody(
        await redeem(code, v).expect(200),
        authSessionSchema,
      ).data;

      await expectReauth(
        await issueAs(
          `Bearer ${session.token.accessToken}`,
          challengeOf(verifier()),
        ),
      );
    });
  });

  it('refuses to mint a code without a session', async () => {
    await request(app.getHttpServer())
      .post('/auth/extension/code')
      .send({ codeChallenge: challengeOf(verifier()) })
      .expect(401);
  });

  it('answers 400 to a malformed body', async () => {
    await issue('not-a-challenge').expect(400);
    await redeem('short', verifier()).expect(400);
  });
});
