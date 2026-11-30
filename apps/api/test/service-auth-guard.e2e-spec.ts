import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication, Type } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { WsAdapter } from '@nestjs/platform-ws';
import request from 'supertest';
import { App } from 'supertest/types';
import type { SplitService } from '../src/libs/common/config/require-split-env';
import { BillingAppModule } from '../src/services/billing/billing-app.module';
import { ConferenceAppModule } from '../src/services/conference/conference-app.module';
import { IdentityAppModule } from '../src/services/identity/identity-app.module';
import { RealtimeTranslateAppModule } from '../src/services/realtime-translate/realtime-translate-app.module';
import { WorkspaceAppModule } from '../src/services/workspace/workspace-app.module';
import { withDatabaseStubs } from './utils/database-client-stubs';

/**
 * Every split service's app root carries the global guard on its own.
 *
 * The guard lives in `AuthGuardModule`, which each root has to import: a root
 * that forgot it would serve every route unauthenticated, and no feature suite
 * would notice, because each boots its own feature module. A missing token is
 * refused at the guard, before identity is ever asked, so the peer URLs below
 * point at nothing.
 */
const ROOTS: readonly [SplitService, Type<unknown>, string][] = [
  ['identity', IdentityAppModule, '/auth/me'],
  ['workspace', WorkspaceAppModule, '/conversations'],
  ['billing', BillingAppModule, '/billing/me'],
  ['conference', ConferenceAppModule, '/conference'],
  ['realtime-translate', RealtimeTranslateAppModule, '/translate/voices'],
];

const UNREACHABLE = 'http://127.0.0.1:1';
const SPLIT_ENV = {
  EVENT_TRANSPORT: 'redis-stream',
  IDENTITY_CLIENT: 'http',
  IDENTITY_SERVICE_URL: UNREACHABLE,
  CREDIT_LEDGER: 'http',
  BILLING_SERVICE_URL: UNREACHABLE,
  INTERNAL_TOKEN_WORKSPACE: 'w'.repeat(40),
  INTERNAL_TOKEN_BILLING: 'b'.repeat(40),
  INTERNAL_TOKEN_CONFERENCE: 'c'.repeat(40),
  INTERNAL_TOKEN_REALTIME_TRANSLATE: 'r'.repeat(40),
};

describe.each(ROOTS)('%s app root (e2e)', (service, root, protectedPath) => {
  const saved: Record<string, string | undefined> = {};
  let app: INestApplication<App>;

  beforeAll(async () => {
    for (const [key, value] of Object.entries({
      ...SPLIT_ENV,
      SERVICE_NAME: service,
    })) {
      saved[key] = process.env[key];
      process.env[key] = value;
    }
    const moduleRef = await withDatabaseStubs(
      Test.createTestingModule({ imports: [root] }),
    ).compile();
    app = moduleRef.createNestApplication();
    app.useWebSocketAdapter(new WsAdapter(app));
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it(`refuses ${protectedPath} without a token`, async () => {
    await request(app.getHttpServer()).get(protectedPath).expect(401);
  });

  it('answers /health without a token', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    expect(res.body).toMatchObject({ status: 'ok' });
  });
});
