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
import { RealtimeTranslateServiceModule } from './realtime-translate-service.module';

/**
 * Realtime translate as its own process: the `/ws/translate` socket and its
 * speech pipeline. It owns no tables: users are verified against identity
 * over HTTP and the meter spends credits through billing's ledger over HTTP.
 *
 * It holds sockets, so it reads identity's revoke events as its own consumer
 * group and closes the sockets a revoke ends; every translation is a paid
 * model call, published for billing to record.
 */
@Module({
  imports: [
    AppConfigModule,
    CommonModule,
    HttpIdentityClientModule,
    AuthGuardModule.forRoot({ adapter: RemoteAuthModule }),
    HttpCreditLedgerModule,
    StreamLlmCallSinkModule,
    SessionRevokeConsumerModule.forGroup('translate'),
    RealtimeTranslateServiceModule,
    HealthModule,
    MetaModule,
  ],
})
export class RealtimeTranslateAppModule {}
