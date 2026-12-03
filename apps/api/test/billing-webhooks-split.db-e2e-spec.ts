import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
// The payment rails with billing running as its own process: checkout, a SePay
// transfer and a Polar order, each posted to the split billing root exactly as
// the provider would, must land in the `billing` schema, the only copy of
// those tables. The rules each rail applies are the composed app's suite
// (billing-webhooks.db-e2e-spec.ts); this one proves only where the rows go
// when billing runs on its own.
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { WsAdapter } from '@nestjs/platform-ws';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import request from 'supertest';
import {
  CREDIT_SECONDS_PER_CREDIT,
  checkoutResponseSchema,
} from '@chatofy/types';
import { serviceDatabaseUrlKey } from '../src/libs/common/prisma/service-database';
import { registerNarrowBodyLimits } from '../src/libs/common/middleware/narrow-body-limits';
import { requestIdMiddleware } from '../src/libs/common/middleware/request-id.middleware';
import { applyServiceEdge } from '../src/libs/internal-http/apply-service-edge';
import { BillingAppModule } from '../src/services/billing/billing-app.module';
import { BillingPrismaService } from '../src/services/billing/prisma/billing-prisma.service';
import { IdentityAppModule } from '../src/services/identity/identity-app.module';
import { registerAndLogin, type Identity } from './utils/auth-fixture';
import { orderPaid, transfer } from './utils/payment-webhook-fixtures';
import { polarHeaders, sepayHeaders } from './utils/payment-webhook-signing';
import { successBody } from './utils/response-body';
import { serviceSchemaUrl } from './utils/service-schema';

// The billing env is validated when the config module is imported, so it is
// set before any import runs. Only the allowlisted address may buy.
const env = vi.hoisted(() => {
  const run = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  const polarSecret = `whsec_${Buffer.from(`polar-${run}-0123456789abcdef`).toString('base64')}`;
  const sepaySecret = `sepay-${run}`;
  const buyer = `split-buyer-${run}@db-e2e.example.com`;
  Object.assign(process.env, {
    BILLING_CHECKOUT_ALLOWLIST: buyer,
    POLAR_ACCESS_TOKEN: 'polar_oat_db_e2e_not_used',
    POLAR_WEBHOOK_SECRET: polarSecret,
    POLAR_PRODUCT_IDS: 'pro_monthly=prod_pro,topup_250=prod_t250',
    SEPAY_WEBHOOK_SECRET: sepaySecret,
    SEPAY_BANK_ACCOUNT: '0123456789',
    SEPAY_BANK: 'MBBank',
  });
  return { run, polarSecret, sepaySecret, buyer };
});

const { run } = env;
const credits = (n: number) => n * CREDIT_SECONDS_PER_CREDIT;

// What every split process holds: its name, the tokens of the callers it
// answers or is, and the event stream in place of in-process events.
const SPLIT_ENV: Record<string, string> = {
  INTERNAL_TOKEN_WORKSPACE: 'w'.repeat(40),
  INTERNAL_TOKEN_BILLING: 'b'.repeat(40),
  INTERNAL_TOKEN_CONFERENCE: 'c'.repeat(40),
  INTERNAL_TOKEN_REALTIME_TRANSLATE: 'r'.repeat(40),
  SERVICE_NAME: 'billing',
  EVENT_TRANSPORT: 'redis-stream',
};
const SPLIT_SCHEMAS = ['identity', 'billing'] as const;

interface Booted {
  app: NestExpressApplication<Server>;
  url: string;
}

/**
 * A service root on a real port, with the edge `createServiceApp` gives every
 * main, in its order: the webhooks' raw-body parsers before the JSON one.
 */
async function boot(root: unknown): Promise<Booted> {
  const moduleRef = await Test.createTestingModule({
    imports: [root as never],
  }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication<Server>>();
  registerNarrowBodyLimits(app);
  app.useBodyParser('json', { limit: '12mb' });
  app.useWebSocketAdapter(new WsAdapter(app));
  app.use(requestIdMiddleware);
  applyServiceEdge(app);
  await app.listen(0, '127.0.0.1');
  const { port } = app.getHttpServer().address() as AddressInfo;
  return { app, url: `http://127.0.0.1:${port}` };
}

type Schema = 'billing';

describe('billing webhooks and checkout, split (db-e2e)', () => {
  const saved: Record<string, string | undefined> = {};
  let identity: Booted;
  let billing: Booted;
  let buyer: Identity;

  const http = () => request(billing.app.getHttpServer());

  /**
   * Rows matching one column in one schema's copy of a table. Raw SQL with
   * the schema written out, so the count says where the row is rather than
   * where the client's own qualification would look.
   */
  async function count(
    schema: Schema,
    table: 'CreditGrant' | 'PaymentOrder' | 'WebhookEvent',
    column: 'externalRef' | 'id' | 'eventId',
    value: string,
  ): Promise<number> {
    const rows = await billing.app
      .get(BillingPrismaService)
      .$queryRawUnsafe<{ n: number }[]>(
        `SELECT count(*)::int AS n FROM "${schema}"."${table}" WHERE "${column}" = $1`,
        value,
      );
    return rows[0]?.n ?? 0;
  }

  /** One row in `billing`, and no `public` copy of the table to hold another. */
  async function expectOnlyInBilling(
    table: Parameters<typeof count>[1],
    column: Parameters<typeof count>[2],
    value: string,
  ) {
    expect(await count('billing', table, column, value)).toBe(1);
    const [row] = await billing.app
      .get(BillingPrismaService)
      .$queryRawUnsafe<{ inPublic: string | null }[]>(
        `SELECT to_regclass('public."${table}"')::text AS "inPublic"`,
      );
    expect(row?.inPublic).toBeNull();
  }

  beforeAll(async () => {
    for (const [key, value] of Object.entries(SPLIT_ENV)) {
      saved[key] = process.env[key];
      process.env[key] = value;
    }
    // Each split root reads only its own schema, migrated by its own chain in
    // the suite's global setup.
    for (const service of SPLIT_SCHEMAS) {
      const key = serviceDatabaseUrlKey(service);
      saved[key] = process.env[key];
      process.env[key] = serviceSchemaUrl(service);
    }
    identity = await boot(IdentityAppModule);
    saved.IDENTITY_SERVICE_URL = process.env.IDENTITY_SERVICE_URL;
    process.env.IDENTITY_SERVICE_URL = identity.url;
    billing = await boot(BillingAppModule);
    buyer = await registerAndLogin(identity.app, { email: env.buyer });
  });

  afterAll(async () => {
    await billing?.app.close();
    await identity?.app.close();
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  async function sepayCheckout() {
    const res = await http()
      .post('/billing/checkout')
      .set('Authorization', buyer.bearer)
      .send({ planCode: 'topup_250', rail: 'sepay' });
    expect(res.status).toBe(201);
    const order = successBody(res, checkoutResponseSchema).data;
    if (order.rail !== 'sepay') throw new Error('expected a SePay order');
    return order;
  }

  it('a checkout writes its order into billing', async () => {
    const order = await sepayCheckout();
    await expectOnlyInBilling('PaymentOrder', 'id', order.orderId);
  });

  it('a matching SePay transfer grants, pays the order and records the delivery in billing', async () => {
    const order = await sepayCheckout();
    const paid = transfer(order.orderCode, 125000);
    const body = JSON.stringify(paid);
    const res = await http()
      .post('/billing/webhooks/sepay')
      .set('content-type', 'application/json')
      .set(sepayHeaders(body, env.sepaySecret))
      .send(body);
    expect(res.status).toBe(200);
    expect(res.text).toBe('{"success":true}');

    await expectOnlyInBilling(
      'CreditGrant',
      'externalRef',
      `sepay:tx:${paid.id}`,
    );
    await expectOnlyInBilling('WebhookEvent', 'eventId', String(paid.id));
    const prisma = billing.app.get(BillingPrismaService);
    expect(
      await prisma.paymentOrder.findUnique({ where: { id: order.orderId } }),
    ).toMatchObject({ status: 'paid' });
    expect(
      await prisma.creditGrant.findFirst({
        where: { externalRef: `sepay:tx:${paid.id}` },
      }),
    ).toMatchObject({
      userId: buyer.userId,
      source: 'topup',
      amount: credits(250),
    });
  });

  it('a Polar top-up order grants and records the delivery in billing', async () => {
    const eventId = `evt_split_topup_${run}`;
    const ref = `polar:order:ord_split_topup_${run}`;
    const body = JSON.stringify(
      orderPaid({
        id: `ord_split_topup_${run}`,
        userId: buyer.userId,
        reason: 'purchase',
      }),
    );
    const res = await http()
      .post('/billing/webhooks/polar')
      .set('content-type', 'application/json')
      .set(polarHeaders(body, env.polarSecret, { id: eventId }))
      .send(body);
    expect(res.status).toBe(202);

    await expectOnlyInBilling('CreditGrant', 'externalRef', ref);
    await expectOnlyInBilling('WebhookEvent', 'eventId', eventId);
    const prisma = billing.app.get(BillingPrismaService);
    expect(
      await prisma.webhookEvent.findFirst({ where: { eventId } }),
    ).toMatchObject({ provider: 'polar', outcome: 'granted' });
    expect(
      await prisma.creditGrant.findFirst({ where: { externalRef: ref } }),
    ).toMatchObject({
      userId: buyer.userId,
      source: 'topup',
      amount: credits(250),
    });
  });
});
