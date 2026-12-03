import { Module } from '@nestjs/common';

import { AuthModule } from './auth/auth.module';
import { PreferencesModule } from './preferences/preferences.module';
import { UsersModule } from './users/users.module';

/**
 * Identity: accounts, sign-in, sessions and per-user preferences. The only
 * service that signs access tokens and the owner of the `User` rows.
 */
@Module({
  imports: [AuthModule, UsersModule, PreferencesModule],
  exports: [AuthModule],
})
export class IdentityServiceModule {}
