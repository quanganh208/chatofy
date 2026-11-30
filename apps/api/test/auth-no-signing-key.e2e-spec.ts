import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { WsAdapter } from '@nestjs/platform-ws';
import { decodeProtectedHeader } from 'jose';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { USER_REPOSITORY } from '../src/services/identity/users/interfaces/user-repository.interface';
import { AiProvidersFactory } from '../src/libs/ai-provider-registry/ai-providers.factory';
import { InMemoryUserRepository } from './utils/in-memory-user.repository';
import { expiredTokenFor, registerAndLogin } from './utils/auth-fixture';

// Production's configuration until the Ed25519 key is added: no
// AUTH_JWT_PRIVATE_KEY, so identity signs HS256 exactly as before EdDSA
// existed. The shared setup generates a key for every other suite; this one
// removes it in `vi.hoisted`, which runs before the imports above — env
// validation happens when the app module is first loaded.
vi.hoisted(() => {
  delete process.env.AUTH_JWT_PRIVATE_KEY;
  delete process.env.AUTH_JWT_SIGN_ALG;
});

describe('auth with no signing key (production before EdDSA)', () => {
  let app: INestApplication<App>;
  let accessToken: string;
  let userId: string;

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue({ $queryRaw: vi.fn().mockResolvedValue([{ '?column?': 1 }]) })
      .overrideProvider(USER_REPOSITORY)
      .useValue(new InMemoryUserRepository())
      .overrideProvider(AiProvidersFactory)
      .useValue({ makeProviders: () => ({}) })
      .compile();
    app = moduleFixture.createNestApplication();
    app.useWebSocketAdapter(new WsAdapter(app));
    await app.init();
    ({ accessToken, userId } = await registerAndLogin(app));
  });

  afterAll(async () => {
    await app?.close();
  });

  it('signs HS256 under the secret, with no kid', () => {
    const header = decodeProtectedHeader(accessToken);
    expect(header.alg).toBe('HS256');
    expect(header).not.toHaveProperty('kid');
  });

  it('accepts its own token', async () => {
    await request(app.getHttpServer())
      .get('/auth/me')
      .set('authorization', `Bearer ${accessToken}`)
      .expect(200);
  });

  it('refuses its own token once expired', async () => {
    await request(app.getHttpServer())
      .get('/auth/me')
      .set('authorization', `Bearer ${await expiredTokenFor(app, userId)}`)
      .expect(401);
  });
});
