import { Module } from '@nestjs/common';

import { AccessTokenKeyringModule } from '../auth/access-token-keyring';
import { UsersModule } from '../users/users.module';
import { IdentityInternalController } from './identity-internal.controller';

/**
 * Identity's internal API. Imported ONLY by the split identity root
 * (`identity-app.module.ts`), never by the monolith, which has no use for it.
 */
@Module({
  imports: [UsersModule, AccessTokenKeyringModule],
  controllers: [IdentityInternalController],
})
export class IdentityInternalModule {}
