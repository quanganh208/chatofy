import {
  Inject,
  Injectable,
  Logger,
  Module,
  type DynamicModule,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';

import { EventStreamsModule } from '../event-streams/event-streams.module';
import { StreamConsumer } from '../event-streams/stream-consumer';
import { REDIS_CLIENT, type RedisClient } from '../redis/redis-client.provider';
import { SessionRevocationModule } from './session-revocation.module';
import { SessionTerminator } from './session-terminator';

const REVOKE_CONSUMER_GROUP = Symbol('REVOKE_CONSUMER_GROUP');

/**
 * Closes this process's sockets for every `user.sessions.revoke` identity
 * publishes. Each service that holds sockets reads as its own group, so each
 * sees every revoke.
 *
 * Only sockets whose token predates the revoke close, so a late or repeated
 * delivery cannot close a socket opened after it. The access-token stamp in
 * the database is what refuses the old tokens; this only ends what is open.
 */
@Injectable()
export class SessionRevokeConsumer implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SessionRevokeConsumer.name);
  private readonly consumer: StreamConsumer<'user.sessions.revoke'>;

  constructor(
    @Inject(REDIS_CLIENT) redis: RedisClient,
    @Inject(REVOKE_CONSUMER_GROUP) group: string,
    private readonly terminator: SessionTerminator,
  ) {
    this.consumer = new StreamConsumer(redis, {
      type: 'user.sessions.revoke',
      group,
      handle: async (events) => {
        for (const { payload } of events) {
          const closed = this.terminator.closeLocal(
            payload.userId,
            new Date(payload.occurredAt),
          );
          this.logger.log(
            `revoke for ${payload.userId}: ${closed} socket(s) closed`,
          );
        }
      },
    });
  }

  onModuleInit(): void {
    this.consumer.start();
  }

  async onModuleDestroy(): Promise<void> {
    await this.consumer.stop();
  }
}

/** `SessionRevokeConsumerModule.forGroup('translate')` in a split socket service. */
@Module({})
export class SessionRevokeConsumerModule {
  static forGroup(group: string): DynamicModule {
    return {
      module: SessionRevokeConsumerModule,
      imports: [EventStreamsModule, SessionRevocationModule],
      providers: [
        { provide: REVOKE_CONSUMER_GROUP, useValue: group },
        SessionRevokeConsumer,
      ],
    };
  }
}
