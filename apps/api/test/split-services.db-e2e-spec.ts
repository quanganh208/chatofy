import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// Identity and billing booted as their own processes' roots, on real ports,
// with billing reaching identity over HTTP — the shape every split service
// takes. Covers the internal API's gate, the user binding of ledger calls,
// the replay of a retried lease, and an identity outage reading as 503.
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { WsAdapter } from '@nestjs/platform-ws';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { AppModule } from '../src/app.module';
import { HttpCreditLedger } from '../src/libs/credit-ledger-client/http-credit-ledger';
import { requestCredential } from '../src/libs/credit-ledger-client/request-credential';
import { applyServiceEdge } from '../src/libs/internal-http/apply-service-edge';
import { BillingAppModule } from '../src/services/billing/billing-app.module';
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
const SPLIT_ENV: Record<string, string> = {
  ...TOKENS,
  SERVICE_NAME: 'billing',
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

const as = (caller: string, token: string) => ({
  'x-internal-caller': caller,
  'x-internal-token': token,
});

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
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    delete process.env.IDENTITY_SERVICE_URL;
  });

  describe("identity's internal API", () => {
    const authState = (id: string) =>
      `/internal/identity/users/${id}/auth-state`;

    it('answers a caller with its own token', async () => {
      const res = await fetch(identity.url + authState(alice.userId), {
        headers: as('workspace', TOKENS.INTERNAL_TOKEN_WORKSPACE),
      });
      expect(res.status).toBe(200);
      expect((await res.json()).data).toEqual({
        passwordChangedAt: null,
        sessionsRevokedAt: null,
      });
    });

    it('reads a user who does not exist as 404', async () => {
      const res = await fetch(identity.url + authState('no-such-user'), {
        headers: as('workspace', TOKENS.INTERNAL_TOKEN_WORKSPACE),
      });
      expect(res.status).toBe(404);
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
      const [user] = (await res.json()).data.users;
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
      const expired = expiredTokenFor(identity.app, alice.userId);
      const res = await openLeaseRaw(expired, alice.userId, `k-expired-${run}`);
      expect(res.status).toBe(200);
    });

    it('refuses an expired token for a debit', async () => {
      const expired = expiredTokenFor(identity.app, alice.userId);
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
      const a = (await first.json()).data;
      const b = (await retry.json()).data;
      expect(a.leaseId).toEqual(expect.any(String));
      expect(b.leaseId).toBe(a.leaseId);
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
