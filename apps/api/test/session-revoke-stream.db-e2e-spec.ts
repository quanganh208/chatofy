import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// Split identity and a split socket service, as two apps in one process with
// their own Redis connections: a revoke identity ends locally reaches the
// other service's sockets as an event, and only sockets opened before it close.
//
// In the database-backed suite though it needs no database: the stream
// library's own spec, in the plain e2e suite, deletes this event type's stream
// between its cases, and the two suites never run at the same time.
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Module } from '@nestjs/common';
import { Test } from '@nestjs/testing';

import { SessionRevocationModule } from '../src/libs/session-revocation/session-revocation.module';
import { SessionRevokeConsumerModule } from '../src/libs/session-revocation/session-revoke-consumer';
import { StreamRevokePublisherModule } from '../src/libs/session-revocation/stream-revoke-publisher';
import {
  SessionTerminator,
  isRevokedBeforeStamp,
  type TerminableTransport,
} from '../src/libs/session-revocation/session-terminator';

/** Sockets by user with their token's iat, closed by the gateways' own rule. */
class FakeSocketTransport implements TerminableTransport {
  readonly open = new Map<string, { userId: string; iat: number }>();
  readonly closed: string[] = [];
  connect(userId: string, iat: number): string {
    const id = randomUUID();
    this.open.set(id, { userId, iat });
    return id;
  }
  closeSessionsFor(userId: string, revokedAt: Date): number {
    let n = 0;
    for (const [id, s] of this.open) {
      if (s.userId === userId && isRevokedBeforeStamp(s.iat, revokedAt)) {
        this.open.delete(id);
        this.closed.push(id);
        n += 1;
      }
    }
    return n;
  }
}

const until = async (check: () => boolean, ms = 5_000) => {
  const deadline = Date.now() + ms;
  while (!check()) {
    if (Date.now() > deadline) throw new Error('timed out waiting');
    await new Promise((r) => setTimeout(r, 25));
  }
};

describe('session revoke over the stream (e2e)', () => {
  let identity: INestApplication;
  let sockets: INestApplication;
  const transport = new FakeSocketTransport();

  beforeAll(async () => {
    @Module({ imports: [StreamRevokePublisherModule, SessionRevocationModule] })
    class IdentitySide {}
    @Module({
      imports: [
        SessionRevocationModule,
        SessionRevokeConsumerModule.forGroup(`test-${randomUUID()}`),
      ],
    })
    class SocketSide {}

    identity = (
      await Test.createTestingModule({ imports: [IdentitySide] }).compile()
    ).createNestApplication({ logger: false });
    sockets = (
      await Test.createTestingModule({ imports: [SocketSide] }).compile()
    ).createNestApplication({ logger: false });
    await identity.init();
    await sockets.init();
    sockets.get(SessionTerminator).register(transport);
  });

  afterAll(async () => {
    await sockets?.close();
    await identity?.close();
  });

  it('closes the other service`s sockets opened before the revoke, and only those', async () => {
    const userId = `u-${randomUUID()}`;
    const revokedAt = new Date(Math.ceil(Date.now() / 1000) * 1000);
    const at = revokedAt.getTime() / 1000;
    const before = transport.connect(userId, at - 30);
    const after = transport.connect(userId, at);
    const other = transport.connect(`v-${randomUUID()}`, at - 30);

    // Identity holds no sockets here: nothing closes locally.
    expect(identity.get(SessionTerminator).terminate(userId, revokedAt)).toBe(
      0,
    );

    await until(() => transport.closed.includes(before));
    expect(transport.open.has(after)).toBe(true);
    expect(transport.open.has(other)).toBe(true);
  });

  it('a late redelivery of an old revoke spares a socket opened since', async () => {
    const userId = `u-${randomUUID()}`;
    const old = new Date(Math.ceil(Date.now() / 1000) * 1000 - 60_000);
    const fresh = transport.connect(userId, old.getTime() / 1000 + 10);
    const marker = transport.connect(userId, old.getTime() / 1000 - 1);

    identity.get(SessionTerminator).terminate(userId, old);

    // The marker predates the stamp, so it closing proves the event arrived.
    await until(() => transport.closed.includes(marker));
    expect(transport.open.has(fresh)).toBe(true);
  });
});
