import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { AuthMailer } from './auth-mailer';
import { MailModule } from './mail.module';

/**
 * `AuthMailer`: the configured-origin link builder and the detached dispatch
 * every flow that mails a link uses — sign-up, recovery and team invites. A lib
 * rather than part of identity, so a service that sends invite mail does not
 * reach into identity for it. Sends still go through MAIL_SENDER and its guard.
 */
@Module({
  imports: [ConfigModule, MailModule],
  providers: [AuthMailer],
  exports: [AuthMailer],
})
export class MailLinksModule {}
