import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// A revoke travelling between split processes: identity, realtime translate
// and conference booted from their own app roots, on real ports, with the
// socket services verifying users against identity over HTTP and reading
// identity's revokes off the Redis stream as their own consumer groups.
//
// What only this suite proves is the whole path: a password change through
// split identity closes `/ws/translate` and `/ws/conference` sockets held by
// other processes, a replayed revoke spares a socket opened since, and a
// refresh-token reuse refuses the old token at the upgrade with no consumer
// running at all, because that refusal reads identity's stamp, not the event.
import { randomBytes } from 'node:crypto';
import { request as httpRequest, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { INestApplication, Type } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { WsAdapter } from '@nestjs/platform-ws';
import {
  WS_SUBPROTOCOL,
  authSessionSchema,
  authTokenSchema,
} from '@chatofy/types';

import { applyServiceEdge } from '../src/libs/internal-http/apply-service-edge';
import { serviceDatabaseUrlKey } from '../src/libs/common/prisma/service-database';
import type { SplitService } from '../src/libs/common/config/require-split-env';
import {
  REDIS_CLIENT,
  type RedisClient,
} from '../src/libs/redis/redis-client.provider';
import {
  REVOKE_PUBLISHER,
  type RevokePublisherPort,
} from '../src/libs/session-revocation/revoke-publisher.port';
import { SessionRevokeConsumer } from '../src/libs/session-revocation/session-revoke-consumer';
import { ConferenceAppModule } from '../src/services/conference/conference-app.module';
import { IdentityAppModule } from '../src/services/identity/identity-app.module';
import {
  ROTATION_GRACE_SECONDS,
  familyKey,
  hashRefreshToken,
  tokenKey,
} from '../src/services/identity/auth/refresh/refresh-token-secret';
import { RefreshTokenStore } from '../src/services/identity/auth/refresh/refresh-token.store';
import {
  USER_REPOSITORY,
  type UserRepository,
} from '../src/services/identity/users/interfaces/user-repository.interface';
import { RealtimeTranslateAppModule } from '../src/services/realtime-translate/realtime-translate-app.module';
import { registerAndLogin, type Identity } from './utils/auth-fixture';
import {
  deployServiceSchema,
  dropServiceSchema,
  serviceSchemaUrl,
} from './utils/service-schema';

const run = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
const OLD = 'the-old-password';
const NEW = 'a-brand-new-password';
/** The longest a revoke may take to close another process's socket. */
const CLOSE_WITHIN_MS = 5_000;

const SPLIT_ENV: Record<string, string> = {
  EVENT_TRANSPORT: 'redis-stream',
  IDENTITY_CLIENT: 'http',
  CREDIT_LEDGER: 'http',
  // Never reached: the meter opens a lease on a turn's first start, and no
  // socket here starts one. Opening and closing a socket costs no credit.
  BILLING_SERVICE_URL: 'http://127.0.0.1:1',
  INTERNAL_TOKEN_WORKSPACE: 'w'.repeat(40),
  INTERNAL_TOKEN_BILLING: 'b'.repeat(40),
  INTERNAL_TOKEN_CONFERENCE: 'c'.repeat(40),
  INTERNAL_TOKEN_REALTIME_TRANSLATE: 'r'.repeat(40),
};
const SPLIT_SCHEMAS = ['identity', 'conference'] as const;

interface Booted {
  app: INestApplication<Server>;
  url: string;
}

/**
 * One split root on its own port. `SERVICE_NAME` is set per boot because each
 * HTTP client reads its caller identity once, when it is built.
 */
async function boot(service: SplitService, root: Type<unknown>) {
  process.env.SERVICE_NAME = service;
  const moduleRef = await Test.createTestingModule({
    imports: [root],
  }).compile();
  const app = moduleRef.createNestApplication<INestApplication<Server>>({
    logger: ['error'],
  });
  app.useWebSocketAdapter(new WsAdapter(app));
  applyServiceEdge(app);
  await app.listen(0, '127.0.0.1');
  const { port } = app.getHttpServer().address() as AddressInfo;
  return { app, url: `http://127.0.0.1:${port}` } satisfies Booted;
}

interface OpenSocket {
  ws: WebSocket;
  /** Resolves with the close code, whoever closed it. */
  closed: Promise<number>;
}

/** Opens an authenticated socket the way a browser does, and waits for it. */
function openSocket(base: Booted, path: string, token: string) {
  return new Promise<OpenSocket>((resolve, reject) => {
    const ws = new WebSocket(`${base.url.replace('http', 'ws')}${path}`, [
      WS_SUBPROTOCOL,
      token,
    ]);
    const closed = new Promise<number>((done) =>
      ws.addEventListener('close', (e) => done(e.code)),
    );
    ws.addEventListener('open', () => resolve({ ws, closed }), { once: true });
    ws.addEventListener(
      'error',
      () => reject(new Error(`${path} did not open`)),
      { once: true },
    );
  });
}

/** The close code, or a failure naming the socket if it is still open after `ms`. */
function closeCodeWithin(
  socket: OpenSocket,
  label: string,
  ms = CLOSE_WITHIN_MS,
) {
  let timer: NodeJS.Timeout | undefined;
  return Promise.race([
    socket.closed,
    new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error(`${label} still open after ${ms} ms`)),
        ms,
      );
    }),
  ]).finally(() => clearTimeout(timer));
}

/**
 * The upgrade's HTTP status, driven by hand: a WebSocket client reports a
 * refused upgrade as a bare error, and the claim here is a 401 before any
 * socket exists.
 */
function upgradeStatus(base: Booted, path: string, token: string) {
  const { port } = new URL(base.url);
  return new Promise<number>((resolve, reject) => {
    const req = httpRequest({
      host: '127.0.0.1',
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

describe('session revoke across split services (db-e2e)', () => {
  const saved: Record<string, string | undefined> = {};
  let identity: Booted;
  let translate: Booted;
  let conference: Booted;
  /** Every socket a case opened, closed in teardown whatever the case did. */
  const sockets: OpenSocket[] = [];
  /** Every raw refresh token this run was handed, so teardown removes its keys. */
  const mintedTokens: string[] = [];

  const open = async (base: Booted, path: string, token: string) => {
    const socket = await openSocket(base, path, token);
    sockets.push(socket);
    return socket;
  };
  /** One socket on each socket service, as one user on two tabs. */
  const openBoth = async (token: string) => ({
    translate: await open(translate, '/ws/translate', token),
    conference: await open(conference, '/ws/conference', token),
  });

  const signIn = (name: string) =>
    registerAndLogin(identity.app, {
      email: `${name}-${run}@split-revoke.example.com`,
      password: OLD,
    });

  const changePassword = async (user: Identity) => {
    const res = await fetch(`${identity.url}/auth/change-password`, {
      method: 'POST',
      headers: {
        authorization: user.bearer,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ currentPassword: OLD, newPassword: NEW }),
    });
    expect(res.status).toBe(200);
    const { token } = authSessionSchema.parse(
      ((await res.json()) as { data: unknown }).data,
    );
    if (token.refreshToken) mintedTokens.push(token.refreshToken);
    return token;
  };

  /** `POST /auth/refresh`; the successor, if any, is noted for teardown. */
  const refresh = async (refreshToken: string) => {
    const res = await fetch(`${identity.url}/auth/refresh`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });
    const body = (await res.json()) as { data?: unknown };
    if (res.status !== 200) return { status: res.status, successor: null };
    const { refreshToken: successor } = authTokenSchema.parse(body.data);
    if (successor) mintedTokens.push(successor);
    return { status: res.status, successor: successor ?? null };
  };

  beforeAll(async () => {
    for (const [key, value] of Object.entries(SPLIT_ENV)) {
      saved[key] = process.env[key];
      process.env[key] = value;
    }
    saved.SERVICE_NAME = process.env.SERVICE_NAME;
    saved.IDENTITY_SERVICE_URL = process.env.IDENTITY_SERVICE_URL;
    // Each split root reads only its own schema, built by its own chain.
    // Realtime translate owns no tables.
    for (const service of SPLIT_SCHEMAS) {
      deployServiceSchema(service);
      const key = serviceDatabaseUrlKey(service);
      saved[key] = process.env[key];
      process.env[key] = serviceSchemaUrl(service);
    }
    identity = await boot('identity', IdentityAppModule);
    process.env.IDENTITY_SERVICE_URL = identity.url;
    translate = await boot('realtime-translate', RealtimeTranslateAppModule);
    conference = await boot('conference', ConferenceAppModule);
  }, 120_000);

  afterAll(async () => {
    for (const { ws } of sockets) ws.close();
    try {
      if (identity && mintedTokens.length > 0) {
        // Only this run's own keys; the leaf names its family.
        const redis = identity.app.get<RedisClient>(REDIS_CLIENT);
        const keys = new Set<string>();
        for (const token of mintedTokens) {
          const leaf = tokenKey(hashRefreshToken(token));
          keys.add(leaf);
          const familyId = await redis.hGet(leaf, 'familyId');
          if (familyId) keys.add(familyKey(familyId));
          const replacedBy = await redis.hGet(leaf, 'replacedBy');
          if (replacedBy) keys.add(tokenKey(replacedBy));
        }
        await redis.del([...keys]);
      }
    } finally {
      await conference?.app.close();
      await translate?.app.close();
      await identity?.app.close();
      try {
        for (const service of SPLIT_SCHEMAS) dropServiceSchema(service);
      } finally {
        for (const [key, value] of Object.entries(saved)) {
          if (value === undefined) delete process.env[key];
          else process.env[key] = value;
        }
      }
    }
  }, 60_000);

  it('closes both services` sockets with 1008 after a password change through identity', async () => {
    const user = await signIn('change');
    const held = await openBoth(user.accessToken);

    await changePassword(user);

    const codes = await Promise.all([
      closeCodeWithin(held.translate, '/ws/translate'),
      closeCodeWithin(held.conference, '/ws/conference'),
    ]);
    expect(codes).toEqual([1008, 1008]);
  });

  it('a replayed revoke spares the sockets opened since', async () => {
    const user = await signIn('replay');
    const before = await openBoth(user.accessToken);
    const replacement = await changePassword(user);
    await Promise.all([
      closeCodeWithin(before.translate, '/ws/translate'),
      closeCodeWithin(before.conference, '/ws/conference'),
    ]);
    const stamp = (
      await identity.app
        .get<UserRepository>(USER_REPOSITORY)
        .findAuthStateById(user.userId)
    )?.passwordChangedAt;
    if (!stamp) throw new Error('the change wrote no stamp');

    // Reconnected with the session the change handed back, as a client does.
    const since = await openBoth(replacement.accessToken);

    // The same revoke again, published the way identity published it, then a
    // marker revoke for another user. Each group reads its stream in order,
    // so once the marker's sockets close the replay has been handled.
    const marker = await signIn('marker');
    const markerSockets = await openBoth(marker.accessToken);
    const publisher = identity.app.get<RevokePublisherPort>(REVOKE_PUBLISHER);
    await publisher.publish(user.userId, stamp);
    await publisher.publish(
      marker.userId,
      new Date(Math.ceil(Date.now() / 1000) * 1000 + 1000),
    );
    await Promise.all([
      closeCodeWithin(markerSockets.translate, 'marker /ws/translate'),
      closeCodeWithin(markerSockets.conference, 'marker /ws/conference'),
    ]);

    // A close the replay caused would already be in flight; give it a moment.
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(since.translate.ws.readyState).toBe(WebSocket.OPEN);
    expect(since.conference.ws.readyState).toBe(WebSocket.OPEN);
  });

  // Its own block, kept last in the file: it stops both consumers for good
  // (a stopped consumer does not restart), so any case after it, or a
  // shuffled order, would see no revoke delivered at all.
  describe('with every consumer stopped', () => {
    it('refuses a token issued before a refresh-token reuse at the upgrade, with no consumer running', async () => {
      const user = await signIn('reuse');
      const family = await identity.app
        .get(RefreshTokenStore)
        .issueFamily(user.userId);
      mintedTokens.push(family.refreshToken);
      // The token is good until the reuse, so a refusal below is the reuse's.
      expect(
        await upgradeStatus(translate, '/ws/translate', user.accessToken),
      ).toBe(101);
      expect(
        await upgradeStatus(conference, '/ws/conference', user.accessToken),
      ).toBe(101);

      // Nothing reads the revoke event from here on: the upgrade check alone
      // has to refuse the old token.
      for (const service of [translate, conference]) {
        await service.app
          .get(SessionRevokeConsumer, { strict: false })
          .onModuleDestroy();
      }

      // A token used after a later generation was: two parties.
      const second = await refresh(family.refreshToken);
      expect(second.status).toBe(200);
      expect((await refresh(second.successor ?? '')).status).toBe(200);
      const redis = identity.app.get<RedisClient>(REDIS_CLIENT);
      const leaf = tokenKey(hashRefreshToken(family.refreshToken));
      const spentAt = Number(await redis.hGet(leaf, 'spentAt'));
      await redis.hSet(leaf, {
        spentAt: String(spentAt - ROTATION_GRACE_SECONDS - 5),
      });
      expect((await refresh(family.refreshToken)).status).toBe(401);

      expect(
        await upgradeStatus(translate, '/ws/translate', user.accessToken),
      ).toBe(401);
      expect(
        await upgradeStatus(conference, '/ws/conference', user.accessToken),
      ).toBe(401);
    });
  });
});
