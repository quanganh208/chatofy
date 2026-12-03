import { Module } from '@nestjs/common';
import { TeamsModule } from '../teams/teams.module';
import { GLOSSARY_STORE } from './interfaces/glossary-store.interface';
import { PrismaGlossaryStore } from './stores/prisma-glossary.store';
import { GlossariesController } from './glossaries.controller';
import { TeamGlossariesController } from './team-glossaries.controller';
import { GlossariesService } from './glossaries.service';
import { WorkspacePrismaModule } from '../prisma/workspace-prisma.module';

@Module({
  imports: [WorkspacePrismaModule, TeamsModule],
  controllers: [GlossariesController, TeamGlossariesController],
  providers: [
    GlossariesService,
    { provide: GLOSSARY_STORE, useClass: PrismaGlossaryStore },
  ],
})
export class GlossariesModule {}
