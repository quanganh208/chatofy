import { Global, Module } from '@nestjs/common';

import {
  IDENTITY_CLIENT,
  type IdentityClientPort,
} from '../../../libs/identity-client/identity-client.port';
import { UsersModule } from '../users/users.module';
import { UsersService } from '../users/users.service';
import { toIdentityProfile } from './identity-profile.mapper';

/**
 * `IDENTITY_CLIENT` answered by identity's own users service, for a process
 * that runs identity beside its callers: the monolith. Global, so workspace
 * and billing read profiles without importing identity. A split service binds
 * the same token to `HttpIdentityClient` instead.
 */
@Global()
@Module({
  imports: [UsersModule],
  providers: [
    {
      provide: IDENTITY_CLIENT,
      inject: [UsersService],
      useFactory: (users: UsersService): IdentityClientPort => ({
        authState: (userId) => users.findAuthStateById(userId),
        profilesByIds: async (ids) =>
          (await users.findManyByIds(ids)).map(toIdentityProfile),
        profileByEmail: async (email) => {
          const user = await users.findByEmail(email);
          return user ? toIdentityProfile(user) : null;
        },
      }),
    },
  ],
  exports: [IDENTITY_CLIENT],
})
export class InProcessIdentityClientModule {}
