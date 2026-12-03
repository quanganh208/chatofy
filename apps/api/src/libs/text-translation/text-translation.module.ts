import { Module } from '@nestjs/common';
import { ProviderRegistry } from '@chatofy/ai-providers';
import { AiProvidersFactory } from '../ai-provider-registry/ai-providers.factory';
import { registerDefaultProviders } from '../ai-provider-registry/register-default-providers';
import { TextTranslationService } from './text-translation.service';

/**
 * The text translator, and the provider registry and factory it resolves
 * through.
 *
 * The registry and factory are provided HERE and exported, rather than by each
 * service that needs a provider, so every importer of this module shares one
 * factory: one warm client per selected backend, one key-pool cooldown, in the
 * monolith exactly as before. The speech pipeline imports this module for the
 * factory as well as the translator.
 */
@Module({
  providers: [
    {
      provide: ProviderRegistry,
      useFactory: () => registerDefaultProviders(new ProviderRegistry()),
    },
    AiProvidersFactory,
    TextTranslationService,
  ],
  exports: [ProviderRegistry, AiProvidersFactory, TextTranslationService],
})
export class TextTranslationModule {}
