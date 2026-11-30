import { Module } from '@nestjs/common';

import { ConversationsModule } from './conversations/conversations.module';
import { GlossariesModule } from './glossaries/glossaries.module';
import { MinutesModule } from './minutes/minutes.module';
import { TeamsModule } from './teams/teams.module';
import { TranslationContextsModule } from './translation-contexts/translation-contexts.module';

/**
 * Workspace: what a user keeps — conversation history and its minutes,
 * translation contexts, glossaries, and the teams that share them.
 */
@Module({
  imports: [
    ConversationsModule,
    TranslationContextsModule,
    GlossariesModule,
    TeamsModule,
    MinutesModule,
  ],
})
export class WorkspaceServiceModule {}
