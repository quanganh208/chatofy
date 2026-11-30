import { Logger } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { RevokePublisherPort } from './revoke-publisher.port';
import type { StreamPublisher } from '../event-streams/stream-publisher';
import { SessionTerminator, isRevokedBeforeStamp } from './session-terminator';
import {
  REVOKE_PUBLISH_BACKOFF_MS,
  StreamRevokePublisher,
} from './stream-revoke-publisher';

const AT = new Date('2026-11-30T10:00:01.000Z');
const transport = (closed = 1) => ({
  closeSessionsFor: vi.fn((_userId: string, _at: Date) => closed),
});

describe('SessionTerminator', () => {
  let error: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    error = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('closes locally up to the stamp and, in the monolith, publishes nothing', () => {
    const t = transport(2);
    const terminator = new SessionTerminator();
    terminator.register(t);
    expect(terminator.terminate('u', AT)).toBe(2);
    expect(t.closeSessionsFor).toHaveBeenCalledWith('u', AT);
  });

  it('publishes the revoke with its stamp when a publisher is bound', async () => {
    const publish = vi.fn(async () => {});
    const terminator = new SessionTerminator({
      publish,
    });
    expect(terminator.terminate('u', AT)).toBe(0);
    await Promise.resolve();
    expect(publish).toHaveBeenCalledWith('u', AT);
  });

  it('never throws, and never waits, when the publish fails', async () => {
    const publisher: RevokePublisherPort = {
      publish: vi.fn(() => Promise.reject(new Error('redis down'))),
    };
    const terminator = new SessionTerminator(publisher);
    expect(() => terminator.terminate('u', AT)).not.toThrow();
    await new Promise((r) => setImmediate(r));
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining('could not publish the revoke'),
    );
  });

  it('closes locally without republishing, for a delivered revoke', () => {
    const publish = vi.fn(async () => {});
    const terminator = new SessionTerminator({
      publish,
    });
    const t = transport();
    terminator.register(t);
    expect(terminator.closeLocal('u', AT)).toBe(1);
    expect(publish).not.toHaveBeenCalled();
  });

  it('keeps closing on the other transports when one throws', () => {
    const terminator = new SessionTerminator();
    const broken = {
      closeSessionsFor: vi.fn(() => {
        throw new Error('boom');
      }),
    };
    const working = transport();
    terminator.register(broken);
    terminator.register(working);
    expect(terminator.terminate('u', AT)).toBe(1);
  });
});

describe('isRevokedBeforeStamp', () => {
  const at = Math.floor(AT.getTime() / 1000);
  it('revokes a socket whose token predates the stamp, or has no iat', () => {
    expect(isRevokedBeforeStamp(at - 1, AT)).toBe(true);
    expect(isRevokedBeforeStamp(undefined, AT)).toBe(true);
  });
  it('spares one issued in or after the stamp`s second', () => {
    expect(isRevokedBeforeStamp(at, AT)).toBe(false);
    expect(isRevokedBeforeStamp(at + 5, AT)).toBe(false);
  });
});

describe('StreamRevokePublisher', () => {
  it('retries a failed publish, then gives up with the error', async () => {
    vi.useFakeTimers();
    const publish = vi
      .fn()
      .mockRejectedValueOnce(new Error('not ready'))
      .mockResolvedValueOnce('id');
    const ok = new StreamRevokePublisher({
      publish,
    } as unknown as StreamPublisher);
    const done = ok.publish('u', AT);
    await vi.runAllTimersAsync();
    await expect(done).resolves.toBeUndefined();
    expect(publish).toHaveBeenCalledTimes(2);
    expect(publish).toHaveBeenLastCalledWith(
      'user.sessions.revoke',
      { userId: 'u', occurredAt: AT.toISOString() },
      AT,
    );

    const down = vi.fn().mockRejectedValue(new Error('down'));
    const failing = new StreamRevokePublisher({
      publish: down,
    } as unknown as StreamPublisher);
    const failed = failing.publish('u', AT).catch((e: unknown) => e);
    await vi.runAllTimersAsync();
    expect(await failed).toBeInstanceOf(Error);
    expect(down).toHaveBeenCalledTimes(REVOKE_PUBLISH_BACKOFF_MS.length + 1);
    vi.useRealTimers();
  });
});
