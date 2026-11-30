import { Module } from '@nestjs/common';

import { AuthGuardModule } from '../../libs/auth-guard/auth-guard.module';
import { CommonModule } from '../../libs/common/common.module';
import { AppConfigModule } from '../../libs/common/config/app-config.module';
import { HttpCreditLedgerModule } from '../../libs/credit-ledger-client/http-credit-ledger.module';
import { HealthModule } from '../../libs/health/health.module';
import { MetaModule } from '../../libs/health/meta/meta.module';
import { HttpIdentityClientModule } from '../../libs/identity-client/http-identity-client.module';
import { RemoteAuthModule } from '../../libs/identity-client/remote-auth.module';
import { StreamLlmCallSinkModule } from '../../libs/llm-usage/stream-llm-call-sink.module';
import { SessionRevokeConsumerModule } from '../../libs/session-revocation/session-revoke-consumer';
import { ConferenceServiceModule } from './conference-service.module';

/**
 * Conference as its own process: meeting rooms, the `/ws/conference`
 * signalling socket and meeting minutes. Users are verified against identity
 * over HTTP and meetings are charged through billing's ledger over HTTP.
 *
 * It holds sockets, so it reads identity's revoke events as its own consumer
 * group and closes the sockets a revoke ends; the chat translation and minutes
 * it runs are paid model calls, published for billing to record.
 */
@Module({
  imports: [
    AppConfigModule,
    CommonModule,
    HttpIdentityClientModule,
    AuthGuardModule.forRoot({ adapter: RemoteAuthModule }),
    HttpCreditLedgerModule,
    StreamLlmCallSinkModule,
    SessionRevokeConsumerModule.forGroup('conference'),
    ConferenceServiceModule,
    HealthModule,
    MetaModule,
  ],
})
export class ConferenceAppModule {}
