import { setTimeout as delay } from 'node:timers/promises';
import { Global, Injectable, Module } from '@nestjs/common';

import { EventStreamsModule } from '../event-streams/event-streams.module';
import { StreamPublisher } from '../event-streams/stream-publisher';
import {
  REVOKE_PUBLISHER,
  type RevokePublisherPort,
} from './revoke-publisher.port';

/** Pauses between publish attempts: about 4 s in all, then it gives up. */
export const REVOKE_PUBLISH_BACKOFF_MS = [250, 500, 1_000, 2_000];

/**
 * Publishes a revoke as `user.sessions.revoke`, stamped with its own time.
 *
 * Retried briefly: a socket has no maximum lifetime, so a revoke lost to a
 * Redis blip, or to a connection still opening at boot, would leave a stolen
 * socket streaming until it disconnects. The stamp in the database still
 * refuses its token everywhere else.
 */
@Injectable()
export class StreamRevokePublisher implements RevokePublisherPort {
  constructor(private readonly events: StreamPublisher) {}

  async publish(userId: string, revokedAt: Date): Promise<void> {
    for (let attempt = 0; ; attempt += 1) {
      try {
        await this.events.publish(
          'user.sessions.revoke',
          { userId, occurredAt: revokedAt.toISOString() },
          revokedAt,
        );
        return;
      } catch (err) {
        const pause = REVOKE_PUBLISH_BACKOFF_MS[attempt];
        if (pause === undefined) throw err;
        await delay(pause);
      }
    }
  }
}

/**
 * Split identity only. Global so the `SessionTerminator` in
 * `SessionRevocationModule` finds the binding without that module knowing
 * which process it runs in; absent, the terminator closes locally only.
 */
@Global()
@Module({
  imports: [EventStreamsModule],
  providers: [{ provide: REVOKE_PUBLISHER, useClass: StreamRevokePublisher }],
  exports: [REVOKE_PUBLISHER],
})
export class StreamRevokePublisherModule {}
