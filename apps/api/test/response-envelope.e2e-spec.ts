import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { WsAdapter } from '@nestjs/platform-ws';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { cleanupOpenApiDoc } from 'nestjs-zod';
import request from 'supertest';
import { App } from 'supertest/types';
import { serviceDescriptorSchema, userSchema } from '@chatofy/types';
import { AppModule } from '../src/app.module';
import { USER_REPOSITORY } from '../src/services/identity/users/interfaces/user-repository.interface';
import { InMemoryUserRepository } from './utils/in-memory-user.repository';
import { registerAndLogin, type Identity } from './utils/auth-fixture';
import { errorBody, readBody, successBody } from './utils/response-body';
import { requestIdMiddleware } from '../src/libs/common/middleware/request-id.middleware';
import { PrismaService } from '../src/prisma/prisma.service';
import { HealthDto } from '../src/libs/health/dto/health.dto';
import { CREDIT_LEDGER } from '../src/services/billing/credits/credit-ledger.port';
import { InMemoryCreditLedger } from './utils/in-memory-credit-ledger';

/** Every account here starts with the monthly Free allowance; the seeded users get more. */
const ledger = new InMemoryCreditLedger();

/**
 * Boots the full AppModule so the APP_* providers (TransformInterceptor,
 * AllExceptionsFilter, ZodValidationPipe) are exercised. PrismaService is mocked
 * (no DB). The bootstrap-level request-id middleware is replicated via app.use,
 * mirroring main.ts.
 */
describe('Response envelope (e2e)', () => {
  let app: INestApplication<App>;
  let identity: Identity;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue({ $queryRaw: vi.fn().mockResolvedValue([{ '?column?': 1 }]) })
      .overrideProvider(USER_REPOSITORY)
      .useValue(new InMemoryUserRepository())
      // The ledger behind the meter and minutes, without a database.
      .overrideProvider(CREDIT_LEDGER)
      .useValue(ledger)
      .compile();

    app = moduleFixture.createNestApplication();
    app.useWebSocketAdapter(new WsAdapter(app));
    app.use(requestIdMiddleware);
    await app.init();
    identity = await registerAndLogin(app);
  });

  afterAll(async () => {
    await app.close();
  });

  it('wraps a successful response in the envelope + sets x-request-id', async () => {
    const res = await request(app.getHttpServer()).get('/').expect(200);

    const body = successBody(res, serviceDescriptorSchema);
    expect(body.success).toBe(true);
    // GET / is the enveloped route this suite anchors on. Asserted field by
    // field rather than with toEqual: `docs` is present only outside
    // production, so an exact match would make the suite NODE_ENV-dependent.
    // `expect.any` is typed `any`; held as `unknown` so the object below is
    // not built from untyped values.
    const anyString: unknown = expect.any(String);
    expect(body.data).toMatchObject({
      name: anyString,
      version: anyString,
      description: anyString,
      status: 'ok',
    });
    expect(body.meta.requestId).toEqual(expect.any(String));
    expect(body.meta.timestamp).toEqual(expect.any(String));
    expect(res.headers['x-request-id']).toBe(body.meta.requestId);
  });

  it('echoes a valid inbound x-request-id', async () => {
    const res = await request(app.getHttpServer())
      .get('/')
      .set('x-request-id', 'trace-abc123')
      .expect(200);
    expect(successBody(res, serviceDescriptorSchema).meta.requestId).toBe(
      'trace-abc123',
    );
    expect(res.headers['x-request-id']).toBe('trace-abc123');
  });

  it('401s a guarded route with no token, in the error envelope', async () => {
    // Asserted here rather than in the health suite, which imports only
    // HealthModule + PrismaModule and so has no guarded route to miss.
    const res = await request(app.getHttpServer()).get('/auth/me').expect(401);
    const body = errorBody(res);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('UNAUTHORIZED');
    expect(body.meta.requestId).toEqual(expect.any(String));
  });

  it('lets the same route through with a token from the real endpoints', async () => {
    const res = await request(app.getHttpServer())
      .get('/auth/me')
      .set('authorization', identity.bearer)
      .expect(200);
    expect(successBody(res, userSchema).data.id).toBe(identity.userId);
  });

  it('returns the error envelope for unknown routes', async () => {
    const res = await request(app.getHttpServer())
      .get('/does-not-exist')
      .expect(404);
    const body = errorBody(res);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('NOT_FOUND');
    expect(body.meta.requestId).toEqual(expect.any(String));
  });

  it('leaves /health responses RAW (excluded from the envelope)', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    const body = readBody(res, HealthDto.schema);
    expect(body.status).toBe('ok');
    expect(body).not.toHaveProperty('success');
    expect(body).not.toHaveProperty('data');
  });

  it('generates an OpenAPI doc with the envelope schema for the descriptor and plain schema for health', () => {
    const builder = new DocumentBuilder()
      .setTitle('test')
      .setVersion('1')
      .build();
    const doc = cleanupOpenApiDoc(SwaggerModule.createDocument(app, builder));

    expect(doc.components?.schemas).toHaveProperty('ServiceDescriptorDto');
    expect(doc.components?.schemas).toHaveProperty('ApiMetaDto');
    expect(doc.components?.schemas).toHaveProperty('HealthDto');

    // The shared apiMetaSchema nests an optional pagination object — assert it
    // renders so the envelope meta isn't silently flattened/dropped.
    const metaSchema = JSON.stringify(doc.components?.schemas?.ApiMetaDto);
    expect(metaSchema).toContain('pagination');
    expect(metaSchema).toContain('totalPages');

    const rootResponse = JSON.stringify(doc.paths['/']?.get?.responses);
    expect(rootResponse).toContain('ServiceDescriptorDto');
    expect(rootResponse).toContain('ApiMetaDto');
    expect(rootResponse).toContain('success');

    const healthResponse = JSON.stringify(doc.paths['/health']?.get?.responses);
    expect(healthResponse).toContain('HealthDto');
    expect(healthResponse).not.toContain('ApiMetaDto');
  });
});
