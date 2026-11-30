import { Module } from '@nestjs/common';
import { MailLinksModule } from '../../../libs/mail/mail-links.module';
import { TeamAccessService } from './team-access.service';
import { TeamMembersController } from './team-members.controller';
import { TeamMembersService } from './team-members.service';
import { TeamsController } from './teams.controller';
import { TeamsService } from './teams.service';
import { TeamInvitesController } from './invites/team-invites.controller';
import { TeamInvitesService } from './invites/team-invites.service';
import { TeamInviteAcceptanceController } from './invites/team-invite-acceptance.controller';
import { TeamInviteAcceptanceService } from './invites/team-invite-acceptance.service';
import { WorkspacePrismaModule } from '../prisma/workspace-prisma.module';

/**
 * Teams, their members and roles.
 *
 * `TeamAccessService` is exported so the library modules (glossaries, AI
 * Contexts) and invites can scope a request to a team; it is the only place a
 * team scope is minted. `MailLinksModule` is imported for `AuthMailer`, which
 * sends the invite mail.
 */
@Module({
  imports: [WorkspacePrismaModule, MailLinksModule],
  controllers: [
    TeamsController,
    TeamMembersController,
    TeamInvitesController,
    TeamInviteAcceptanceController,
  ],
  providers: [
    TeamAccessService,
    TeamsService,
    TeamMembersService,
    TeamInvitesService,
    TeamInviteAcceptanceService,
  ],
  exports: [TeamAccessService],
})
export class TeamsModule {}
