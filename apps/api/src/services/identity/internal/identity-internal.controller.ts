import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  identityUserLookupRequestSchema,
  type IdentityAuthState,
  type IdentityJwks,
  type IdentityUserLookupResponse,
} from '@chatofy/types/internal';

import { Public } from '../../../libs/auth-guard/public.decorator';
import { InternalGuard } from '../../../libs/internal-http/internal.guard';
import { AccessTokenKeyring } from '../auth/access-token-keyring';
import { UsersService } from '../users/users.service';
import { toIdentityProfile } from './identity-profile.mapper';

/**
 * Identity's internal API: what other services may read about a user. Each
 * route is `@Public()` to the user guard, because the caller is a service
 * proven by `InternalGuard` on the class, not a user. Mounted only by the
 * split identity root.
 */
@UseGuards(InternalGuard)
@Controller('internal/identity')
export class IdentityInternalController {
  constructor(
    private readonly users: UsersService,
    private readonly keyring: AccessTokenKeyring,
  ) {}

  /**
   * The public key access tokens are signed with. Empty when identity has no
   * Ed25519 key, which a verifier reads as identity being unusable — never as
   * "no token is valid" (see `JwksKeyCache`).
   */
  @Public()
  @Get('jwks')
  jwks(): IdentityJwks {
    const key = this.keyring.signingKey;
    return { keys: key ? [key.jwk] : [] };
  }

  @Public()
  @Get('users/:id/auth-state')
  async authState(@Param('id') id: string): Promise<IdentityAuthState | null> {
    const state = await this.users.findAuthStateById(id);
    // Absence is data, not a 404 — see the contract.
    if (!state) return null;
    return {
      passwordChangedAt: state.passwordChangedAt?.toISOString() ?? null,
      sessionsRevokedAt: state.sessionsRevokedAt?.toISOString() ?? null,
    };
  }

  @Public()
  @Post('users/lookup')
  @HttpCode(200)
  async lookup(@Body() body: unknown): Promise<IdentityUserLookupResponse> {
    const request = identityUserLookupRequestSchema.safeParse(body);
    if (!request.success)
      throw new BadRequestException(request.error.issues[0]?.message);
    if (request.data.ids !== undefined) {
      const users = await this.users.findManyByIds(request.data.ids);
      return { users: users.map(toIdentityProfile) };
    }
    const user = await this.users.findByEmail(request.data.email ?? '');
    return { users: user ? [toIdentityProfile(user)] : [] };
  }
}
