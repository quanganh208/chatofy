import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// Identity and billing booted as their own processes' roots, on real ports,
// with billing reaching identity over HTTP — the shape every split service
// takes. Covers the internal API's gate, the user binding of ledger calls,
// the replay of a retried lease, and an identity outage reading as 503.
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { WsAdapter } from '@nestjs/platform-ws';
import { request as httpRequest, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { JwtService } from '@nestjs/jwt';
import { decodeProtectedHeader } from 'jose';
import { AppModule } from '../src/app.module';
import { HttpIdentityClient } from '../src/libs/identity-client/http-identity-client';
import { IdentityUnavailableError } from '../src/libs/identity-client/identity-unavailable.error';
import { HttpCreditLedger } from '../src/libs/credit-ledger-client/http-credit-ledger';
import { requestCredential } from '../src/libs/credit-ledger-client/request-credential';
import { applyServiceEdge } from '../src/libs/internal-http/apply-service-edge';
import { BillingAppModule } from '../src/services/billing/billing-app.module';
import { StreamPublisher } from '../src/libs/event-streams/stream-publisher';
import { StreamLlmCallSink } from '../src/libs/llm-usage/stream-llm-call-sink';
import { serviceDatabaseUrlKey } from '../src/libs/common/prisma/service-database';
import { BillingPrismaService } from '../src/services/billing/prisma/billing-prisma.service';
import {
  deployServiceSchema,
  dropServiceSchema,
  serviceSchemaUrl,
} from './utils/service-schema';
import { IdentityAppModule } from '../src/services/identity/identity-app.module';
import {
  registerAndLogin,
  expiredTokenFor,
  type Identity,
} from './utils/auth-fixture';

const run = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
const TOKENS = {
  INTERNAL_TOKEN_WORKSPACE: 'w'.repeat(40),
  INTERNAL_TOKEN_BILLING: 'b'.repeat(40),
  INTERNAL_TOKEN_CONFERENCE: 'c'.repeat(40),
  INTERNAL_TOKEN_REALTIME_TRANSLATE: 'r'.repeat(40),
};
/** The purpose-token secret identity booted with (setup-env-db defaults it). */
const identitySecret = (): string => {
  const secret = process.env.AUTH_JWT_SECRET;
  if (!secret) throw new Error('AUTH_JWT_SECRET is not set for this suite');
  return secret;
};
const SPLIT_ENV: Record<string, string> = {
  ...TOKENS,
  SERVICE_NAME: 'billing',
  EVENT_TRANSPORT: 'redis-stream',
};

async function boot(
  root: unknown,
): Promise<{ app: INestApplication<Server>; url: string }> {
  const moduleRef = await Test.createTestingModule({
    imports: [root as never],
  }).compile();
  const app = moduleRef.createNestApplication<INestApplication<Server>>();
  // The monolith's socket gateways need a driver; the split roots have none.
  app.useWebSocketAdapter(new WsAdapter(app));
  applyServiceEdge(app);
  await app.listen(0, '127.0.0.1');
  const { port } = app.getHttpServer().address() as AddressInfo;
  return { app, url: `http://127.0.0.1:${port}` };
}

/** The success envelope's `data`, typed by the caller. */
async function dataOf<T>(res: Response): Promise<T> {
  const body = (await res.json()) as { data: T };
  return body.data;
}

const as = (caller: string, token: string) => ({
  'x-internal-caller': caller,
  'x-internal-token': token,
});

const SPLIT_SCHEMAS = ['identity', 'billing'] as const;

describe('split identity and billing (db-e2e)', () => {
  const saved: Record<string, string | undefined> = {};
  let identity: { app: INestApplication<Server>; url: string };
  let billing: { app: INestApplication<Server>; url: string };
  let alice: Identity;
  let bob: Identity;

  beforeAll(async () => {
    for (const [key, value] of Object.entries(SPLIT_ENV)) {
      saved[key] = process.env[key];
      process.env[key] = value;
    }
    // Each split root reads only its own schema, built here by its own chain.
    for (const service of SPLIT_SCHEMAS) {
      deployServiceSchema(service);
      const key = serviceDatabaseUrlKey(service);
      saved[key] = process.env[key];
      process.env[key] = serviceSchemaUrl(service);
    }
    identity = await boot(IdentityAppModule);
    process.env.IDENTITY_SERVICE_URL = identity.url;
    billing = await boot(BillingAppModule);
    alice = await registerAndLogin(identity.app, {
      email: `split-a-${run}@db-e2e.example.com`,
    });
    bob = await registerAndLogin(identity.app, {
      email: `split-b-${run}@db-e2e.example.com`,
    });
  });

  afterAll(async () => {
    await billing?.app.close();
    await identity?.app.close();
    try {
      for (const service of SPLIT_SCHEMAS) dropServiceSchema(service);
    } finally {
      for (const [key, value] of Object.entries(saved)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
      delete process.env.IDENTITY_SERVICE_URL;
    }
  });

  describe("identity's internal API", () => {
    const authState = (id: string) =>
      `/internal/identity/users/${id}/auth-state`;

    it('answers a caller with its own token', async () => {
      const res = await fetch(identity.url + authState(alice.userId), {
        headers: as('workspace', TOKENS.INTERNAL_TOKEN_WORKSPACE),
      });
      expect(res.status).toBe(200);
      expect(await dataOf<Record<string, unknown> | null>(res)).toEqual({
        passwordChangedAt: null,
        sessionsRevokedAt: null,
      });
    });

    it('publishes the public key its access tokens name by kid', async () => {
      const res = await fetch(`${identity.url}/internal/identity/jwks`, {
        headers: as('conference', TOKENS.INTERNAL_TOKEN_CONFERENCE),
      });
      expect(res.status).toBe(200);
      const { keys } = await dataOf<{ keys: Record<string, unknown>[] }>(res);
      expect(keys).toHaveLength(1);
      expect(keys[0]).toMatchObject({
        kty: 'OKP',
        crv: 'Ed25519',
        kid: decodeProtectedHeader(alice.accessToken).kid,
      });
      // The public half only.
      expect(keys[0]).not.toHaveProperty('d');
    });

    it('answers a user who does not exist with null, not a 404', async () => {
      const res = await fetch(identity.url + authState('no-such-user'), {
        headers: as('workspace', TOKENS.INTERNAL_TOKEN_WORKSPACE),
      });
      expect(res.status).toBe(200);
      expect(await dataOf<Record<string, unknown> | null>(res)).toBeNull();
    });

    it('reads a wrong caller token as identity being unavailable, never as a gone user', async () => {
      const misconfigured = new HttpIdentityClient({
        baseUrl: identity.url,
        identity: { caller: 'billing', token: 'x'.repeat(40) },
      });
      await expect(
        misconfigured.authState(alice.userId),
      ).rejects.toBeInstanceOf(IdentityUnavailableError);
    });

    it('answers 404 to an absolute-form request line, even with a valid token', async () => {
      const { port } = new URL(identity.url);
      const status = await new Promise<number | undefined>(
        (resolve, reject) => {
          const req = httpRequest(
            {
              host: '127.0.0.1',
              port,
              path: `http://127.0.0.1:${port}${authState(alice.userId)}`,
              headers: as('workspace', TOKENS.INTERNAL_TOKEN_WORKSPACE),
            },
            (res) => {
              res.resume();
              resolve(res.statusCode);
            },
          );
          req.on('error', reject);
          req.end();
        },
      );
      expect(status).toBe(404);
    });

    it.each([
      ['no credential', {}],
      ['an empty token', as('workspace', '')],
      [
        "another caller's token",
        as('workspace', TOKENS.INTERNAL_TOKEN_BILLING),
      ],
      ['an unknown caller', as('identity', TOKENS.INTERNAL_TOKEN_WORKSPACE)],
      [
        'a caller the route does not allow',
        as('realtime-translate', TOKENS.INTERNAL_TOKEN_REALTIME_TRANSLATE),
      ],
    ])('answers 404 to %s', async (_label, headers) => {
      const res = await fetch(
        `${identity.url}/internal/identity/users/lookup`,
        {
          method: 'POST',
          headers: { ...headers, 'content-type': 'application/json' },
          body: JSON.stringify({ ids: [alice.userId] }),
        },
      );
      expect(res.status).toBe(404);
    });

    it.each(['/Internal', '/INTERNAL', '/%2Finternal', '//internal'])(
      'answers 404 to %s, even with a valid token',
      async (prefix) => {
        const res = await fetch(
          `${identity.url}${prefix}/identity/users/${alice.userId}/auth-state`,
          {
            headers: as('workspace', TOKENS.INTERNAL_TOKEN_WORKSPACE),
          },
        );
        expect(res.status).toBe(404);
      },
    );

    it('returns only the profile fields other services may read', async () => {
      const res = await fetch(
        `${identity.url}/internal/identity/users/lookup`,
        {
          method: 'POST',
          headers: {
            ...as('workspace', TOKENS.INTERNAL_TOKEN_WORKSPACE),
            'content-type': 'application/json',
          },
          body: JSON.stringify({ email: alice.email }),
        },
      );
      expect(res.status).toBe(200);
      const { users } = await dataOf<{ users: Record<string, unknown>[] }>(res);
      expect(users).toHaveLength(1);
      const user = users[0] ?? {};
      expect(Object.keys(user).sort()).toEqual([
        'avatarKey',
        'email',
        'id',
        'locale',
        'name',
      ]);
      expect(user.id).toBe(alice.userId);
    });
  });

  it('mounts no internal route in the monolith', async () => {
    const mono = await boot(AppModule);
    try {
      const res = await fetch(
        `${mono.url}/internal/identity/users/${alice.userId}/auth-state`,
        {
          headers: as('workspace', TOKENS.INTERNAL_TOKEN_WORKSPACE),
        },
      );
      expect(res.status).toBe(404);
    } finally {
      await mono.app.close();
    }
  });

  describe("billing's ledger over HTTP", () => {
    const ledger = () =>
      new HttpCreditLedger({
        baseUrl: billing.url,
        identity: {
          caller: 'realtime-translate',
          token: TOKENS.INTERNAL_TOKEN_REALTIME_TRANSLATE,
        },
      });
    const openLeaseRaw = (token: string, userId: string, key: string) =>
      fetch(`${billing.url}/internal/billing/ledger/open-lease`, {
        method: 'POST',
        headers: {
          ...as('realtime-translate', TOKENS.INTERNAL_TOKEN_REALTIME_TRANSLATE),
          'content-type': 'application/json',
          'x-user-token': token,
        },
        body: JSON.stringify({ userId, want: 60, idempotencyKey: key }),
      });

    it('opens a lease for the user whose token it carries', async () => {
      const lease = await requestCredential.run(
        { accessToken: alice.accessToken },
        () => ledger().openLease(alice.userId, 60),
      );
      expect(lease.state).toBe('ok');
      await expect(ledger().closeLease(lease.leaseId)).resolves.toMatchObject({
        state: 'ok',
      });
    });

    it("refuses a lease for one user under another's token, and with none", async () => {
      expect(
        (await openLeaseRaw(bob.accessToken, alice.userId, `k-other-${run}`))
          .status,
      ).toBe(403);
      await expect(ledger().openLease(alice.userId, 60)).rejects.toThrow(/403/);
    });

    it('accepts an expired token for open-lease, which a live socket outlives', async () => {
      const expired = await expiredTokenFor(identity.app, alice.userId);
      const res = await openLeaseRaw(expired, alice.userId, `k-expired-${run}`);
      expect(res.status).toBe(200);
    });

    it('refuses an open-lease token issued more than a day ago', async () => {
      const stale = await expiredTokenFor(
        identity.app,
        alice.userId,
        25 * 60 * 60,
      );
      const res = await openLeaseRaw(stale, alice.userId, `k-stale-${run}`);
      expect(res.status).toBe(403);
    });

    it('answers a retried extend-lease with the first extension', async () => {
      const opened = await openLeaseRaw(
        alice.accessToken,
        alice.userId,
        `k-ext-open-${run}`,
      );
      const { leaseId } = await dataOf<{ leaseId: string }>(opened);
      const extend = () =>
        fetch(`${billing.url}/internal/billing/ledger/extend-lease`, {
          method: 'POST',
          headers: {
            ...as(
              'realtime-translate',
              TOKENS.INTERNAL_TOKEN_REALTIME_TRANSLATE,
            ),
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            leaseId,
            want: 60,
            idempotencyKey: `k-ext-${run}`,
          }),
        }).then((r) => dataOf<unknown>(r));
      const [a, b] = await Promise.all([extend(), extend()]);
      expect(b).toEqual(a);
    });

    it('refuses an expired token for a debit', async () => {
      const expired = await expiredTokenFor(identity.app, alice.userId);
      await expect(
        requestCredential.run({ accessToken: expired }, () =>
          ledger().debit({
            userId: alice.userId,
            amount: 1,
            idempotencyKey: `debit-${run}`,
          }),
        ),
      ).rejects.toThrow(/403/);
    });

    it('answers a retried open-lease with the first lease, not a second one', async () => {
      const key = `k-replay-${run}`;
      const [first, retry] = await Promise.all([
        openLeaseRaw(alice.accessToken, alice.userId, key),
        openLeaseRaw(alice.accessToken, alice.userId, key),
      ]);
      const a = await dataOf<{ leaseId: string }>(first);
      const b = await dataOf<{ leaseId: string }>(retry);
      expect(a.leaseId).toEqual(expect.any(String));
      expect(b.leaseId).toBe(a.leaseId);
    });
  });

  describe("billing's user auth", () => {
    it('accepts the EdDSA token identity issued, verified by its published key', async () => {
      expect(decodeProtectedHeader(alice.accessToken).alg).toBe('EdDSA');
      const res = await fetch(`${billing.url}/billing/me`, {
        headers: { authorization: alice.bearer },
      });
      expect(res.status).toBe(200);
    });

    it("refuses an HS256 token signed with identity's own secret, as identity does", async () => {
      // AUTH_JWT_SECRET only derives purpose-token keys now. An access token
      // MACed with it directly is refused by identity and by every split
      // service, which holds no secret at all.
      const hs = new JwtService({
        secret: identitySecret(),
      }).sign({ sub: alice.userId }, { expiresIn: '15m' });
      expect(decodeProtectedHeader(hs).alg).toBe('HS256');
      for (const url of [
        `${billing.url}/billing/me`,
        `${identity.url}/auth/me`,
      ]) {
        const res = await fetch(url, {
          headers: { authorization: `Bearer ${hs}` },
        });
        expect(res.status).toBe(401);
      }
    });
  });

  describe('LLM usage over the stream', () => {
    /** Polls the table, so the case waits for the consumer instead of a guess. */
    const rowsFor = async (promptHash: string, want: number) => {
      const prisma = billing.app.get(BillingPrismaService);
      const deadline = Date.now() + 10_000;
      for (;;) {
        const rows = await prisma.llmCallRecord.findMany({
          where: { promptHash },
        });
        if (rows.length >= want || Date.now() > deadline) return rows;
        await new Promise((r) => setTimeout(r, 50));
      }
    };

    it('writes a call another service published, attributed and once', async () => {
      // What a split translate or conference process runs as its sink.
      const sink = new StreamLlmCallSink(billing.app.get(StreamPublisher));
      const promptHash = `stream-${run}`;
      sink.record(
        {
          kind: 'translate',
          purpose: 'final',
          host: 'commandcode',
          model: 'm',
          ms: 12,
          ok: true,
          inputTokens: 10,
          outputTokens: 2,
          promptHash,
        },
        { userId: alice.userId, sessionId: 's-1' },
      );
      await sink.flush();

      const [row] = await rowsFor(promptHash, 1);
      expect(row).toMatchObject({
        userId: alice.userId,
        sessionId: 's-1',
        inputTokens: 10,
      });

      // A redelivery, or a batch republished after a partial outage, then a
      // marker: one consumer reads in order, so once the marker is written
      // the duplicate has been handled.
      const { createdAt: _createdAt, ...payload } = row!;
      const publisher = billing.app.get(StreamPublisher);
      await publisher.publish('llm-call.recorded', payload);
      await publisher.publish('llm-call.recorded', {
        ...payload,
        id: `marker-${run}`,
        promptHash: `marker-${run}`,
      });
      expect(await rowsFor(`marker-${run}`, 1)).toHaveLength(1);
      expect(await rowsFor(promptHash, 1)).toHaveLength(1);
    });
  });

  it('answers 503, never 401, when identity is down', async () => {
    await identity.app.close();
    const res = await fetch(`${billing.url}/billing/me`, {
      headers: { authorization: alice.bearer },
    });
    expect(res.status).toBe(503);
  });
});
