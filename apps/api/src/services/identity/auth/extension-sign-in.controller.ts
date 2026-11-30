import {
  Body,
  Controller,
  HttpCode,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type { AuthSession, ExtensionCode } from '@chatofy/types';
import type { Request } from 'express';
import { Public } from '../../../libs/auth-guard/public.decorator';
import { ApiEnvelopeResponse } from '../../../libs/common/swagger/api-envelope-response.helper';
import { ApiErrorResponses } from '../../../libs/common/swagger/api-error-response.helper';
import {
  AuthSessionDto,
  ExtensionCodeDto,
  ExtensionCodeRequestDto,
  ExtensionTokenRequestDto,
} from './dto/auth.dto';
import { ExtensionSignInService } from './extension-sign-in.service';
import { UserThrottlerGuard } from '../../../libs/auth-guard/user-throttler.guard';

/**
 * Signing the browser extension in through the web.
 *
 * ITS OWN CONTROLLER because the two routes need different throttle keys, and
 * a throttler guard is chosen per route here rather than per class:
 *
 * - `code` is called by the Next server, one address for every web user, so it
 *   counts per USER. A per-IP limit there would be one global cap.
 * - `token` is called by the extension from the user's own browser, so it
 *   counts per IP like login.
 */
@ApiTags('auth')
@Controller('auth/extension')
export class ExtensionSignInController {
  constructor(private readonly flow: ExtensionSignInService) {}

  /**
   * Guarded — it carries no `@Public()` — and bound to the CALLER: the user id
   * comes from the verified token, never from the body.
   *
   * And only for a RECENT primary sign-in: 403 `REAUTH_REQUIRED` when the
   * token's `auth_time` is missing or older than ten minutes. See
   * `ExtensionSignInService.issueCode`.
   *
   * Ten a minute per user: each call is one click on "Connect", and a code
   * nobody redeems simply expires.
   */
  @Post('code')
  @HttpCode(200)
  @ApiBearerAuth()
  @UseGuards(UserThrottlerGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Mint a one-time code that signs the browser extension in',
  })
  @ApiEnvelopeResponse(ExtensionCodeDto, {
    description:
      'A one-time code bound to the caller and to the PKCE challenge, valid for 60 seconds. Hand it to the extension; it is useless without the verifier the extension kept. Requires a primary sign-in (password or Google) within the last 10 minutes; otherwise 403 with code `REAUTH_REQUIRED`, after which the client re-authenticates and retries.',
  })
  @ApiErrorResponses(400, 401, 403, 429, 503)
  issueCode(
    @Req() req: Request,
    @Body() body: ExtensionCodeRequestDto,
  ): Promise<ExtensionCode> {
    return this.flow.issueCode(
      req.auth!.userId,
      req.auth!.authTime,
      body.codeChallenge,
    );
  }

  /**
   * @Public() by necessity: the extension has no session yet — this is how it
   * gets one. The code plus the PKCE verifier IS the credential.
   *
   * One generic 401 for every refusal, and the code is spent by the first
   * attempt even when the verifier is wrong. 503, never 401, when the code
   * store is unreachable.
   */
  @Post('token')
  @Public()
  @HttpCode(200)
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Trade a one-time code and its PKCE verifier for a session',
  })
  @ApiEnvelopeResponse(AuthSessionDto, {
    description:
      'A fresh session with its own refresh family. The code is now spent.',
  })
  @ApiErrorResponses(400, 401, 429, 503)
  redeem(@Body() body: ExtensionTokenRequestDto): Promise<AuthSession> {
    return this.flow.redeem(body.code, body.codeVerifier);
  }
}
