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
import { WorkspaceServiceModule } from './workspace-service.module';

/**
 * Workspace as its own process: conversation history and minutes,
 * translation contexts, glossaries and teams. Users are verified against
 * identity over HTTP, minutes are charged through billing's ledger over HTTP,
 * and the paid model calls minutes make reach billing as stream events.
 * Conversation audio storage comes with the conversations module itself.
 */
@Module({
  imports: [
    AppConfigModule,
    CommonModule,
    HttpIdentityClientModule,
    AuthGuardModule.forRoot({ adapter: RemoteAuthModule }),
    HttpCreditLedgerModule,
    StreamLlmCallSinkModule,
    WorkspaceServiceModule,
    HealthModule,
    MetaModule,
  ],
})
export class WorkspaceAppModule {}
