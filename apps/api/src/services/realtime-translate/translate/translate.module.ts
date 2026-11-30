import { Module } from '@nestjs/common';
import { AuthModule } from '../../identity/auth/auth.module';
import { CreditsModule } from '../../billing/credits/credits.module';
import { TranslationMeter } from '../metering/translation-meter';
import { ProviderRegistry } from '@chatofy/ai-providers';
import { AiProvidersFactory } from '../../../libs/ai-provider-registry/ai-providers.factory';
import { registerDefaultProviders } from '../../../libs/ai-provider-registry/register-default-providers';
import { SpeechLanguageSupport } from './providers/speech-language-support';
import { PipelineTranslatorService } from './services/pipeline-translator.service';
import { TranslationSessionService } from './services/translation-session.service';
import { TurnMetricsRecorder } from './services/turn-metrics.recorder';
import {
  DeclaredLanguageIdentifier,
  LANGUAGE_IDENTIFIER,
} from './session/language-identifier';
import { TranslateController } from './translate.controller';
import { TranslateGateway } from './translate.gateway';

/**
 * Translate module.
 *
 * Both transports run the same turn through PipelineTranslatorService, so the
 * REST path stays a faithful latency baseline for the streaming one:
 *
 * - REST: POST /translate → TranslateController → PipelineTranslatorService
 *   (providers resolved by name through the ProviderRegistry populated here —
 *   the composition root; see register-default-providers.ts).
 * - WS: /ws/translate → TranslateGateway (transport + validation) →
 *   TranslationSessionService (per-connection state machine) → the same
 *   pipeline.
 */
@Module({
  imports: [AuthModule, CreditsModule],
  controllers: [TranslateController],
  providers: [
    TranslateGateway,
    {
      provide: ProviderRegistry,
      useFactory: () => registerDefaultProviders(new ProviderRegistry()),
    },
    AiProvidersFactory,
    SpeechLanguageSupport,
    PipelineTranslatorService,
    TranslationSessionService,
    TurnMetricsRecorder,
    // Bills each connection's accepted audio against the credit ledger.
    TranslationMeter,
    // The real policy every turn runs today: trust the client's declared
    // language outright. Swapping in an audio-based identifier later is a
    // one-line change here, not a rewire of the callers that use the token.
    { provide: LANGUAGE_IDENTIFIER, useClass: DeclaredLanguageIdentifier },
  ],
  exports: [PipelineTranslatorService],
})
export class TranslateModule {}
