import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { WsAdapter } from '@nestjs/platform-ws';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { CREDIT_LEDGER } from '../src/services/billing/credits/credit-ledger.port';
import { USER_REPOSITORY } from '../src/services/identity/users/interfaces/user-repository.interface';
import { InMemoryCreditLedger } from './utils/in-memory-credit-ledger';
import { InMemoryUserRepository } from './utils/in-memory-user.repository';

/** `POST /auth/login`'s own @Throttle limit per minute (auth.controller.ts). */
const LOGIN_LIMIT = 10;

/**
 * The global guard and the throttler root live in `AuthGuardModule`, not in
 * identity's AuthModule, so a composition root that forgot it would serve every
 * route unauthenticated and every throttled route unthrottled. This boots the
 * monolith's `AppModule` and checks both are still in force.
 */
describe('Auth guard root (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue({ $queryRaw: vi.fn().mockResolvedValue([{ '?column?': 1 }]) })
      .overrideProvider(USER_REPOSITORY)
      .useValue(new InMemoryUserRepository())
      .overrideProvider(CREDIT_LEDGER)
      .useValue(new InMemoryCreditLedger())
      .compile();

    app = moduleFixture.createNestApplication();
    app.useWebSocketAdapter(new WsAdapter(app));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('refuses a protected route without a token', async () => {
    await request(app.getHttpServer()).get('/auth/me').expect(401);
  });

  it('answers 429 on the login route once its limit is spent', async () => {
    const attempt = () =>
      request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: 'nobody@example.com', password: 'wrong-password-1' });
    for (let i = 0; i < LOGIN_LIMIT; i += 1) {
      const res = await attempt();
      expect(res.status).not.toBe(429);
    }
    expect((await attempt()).status).toBe(429);
  });
});
