import { createHash, timingSafeEqual } from 'node:crypto';
import {
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import type { AuthSession, ExtensionCode } from '@chatofy/types';
import { CodedHttpException } from '../../../libs/common/exceptions/coded-http.exception';
import { UsersService } from '../users/users.service';
import { AuthService } from './auth.service';
import { isAccessTokenRevoked } from '../../../libs/auth-guard/password-change-revocation';
import { isPrimarySignInFresh } from '../../../libs/auth-guard/primary-sign-in-freshness';
import {
  type ExtensionCodeEntry,
  ExtensionSignInCodeStore,
} from './extension-sign-in-code.store';

/**
 * The one message every refused redemption gets. Unknown, expired, already
 * used, wrong verifier and deleted account all read the same, so a caller
 * cannot learn which of them it hit.
 */
const CODE_REFUSED = 'This sign-in link is no longer valid';

/** What a stale session is told. The client reads the code, not this text. */
const REAUTH_REQUIRED =
  'Confirm your password or sign in with Google again to connect the extension';

/**
 * Signing the browser extension in through the web, with PKCE (S256).
 *
 * The extension keeps a random verifier and sends only its SHA-256 (the
 * challenge) through the web page. The signed-in web asks for a one-time code
 * bound to that challenge; the extension redeems the code together with the
 * verifier. A code lifted off the page is useless without the verifier, which
 * never left the extension.
 *
 * Same failure taxonomy as `SessionRefreshService`: a refused code is 401, a
 * Redis fault is 503 and never 401. The extension reads 401 as "start over",
 * and an infrastructure blip must not be mistaken for that.
 */
@Injectable()
export class ExtensionSignInService {
  private readonly logger = new Logger(ExtensionSignInService.name);

  constructor(
    private readonly codes: ExtensionSignInCodeStore,
    private readonly users: UsersService,
    private readonly auth: AuthService,
  ) {}

  /**
   * Mints a code for the caller; `userId` and `authTime` come from the verified
   * token, never from the body.
   *
   * Refused unless the session proved a primary credential — a password or a
   * Google id_token — within `PRIMARY_SIGN_IN_MAX_AGE_SECONDS`. Without that, a
   * live access token alone (one an XSS can read) would be enough to turn a
   * fifteen-minute credential into a thirty-day extension family. Renewals keep
   * the original `auth_time` and extension sessions carry none, so neither a
   * script renewing the web session nor an extension session can pass.
   *
   * 403 `REAUTH_REQUIRED`, never 401: the web reads a 401 as "signed out" and
   * would end the session the user is about to confirm. Checked before the
   * code store is touched, so a refusal costs nothing.
   */
  async issueCode(
    userId: string,
    authTime: number | undefined,
    codeChallenge: string,
  ): Promise<ExtensionCode> {
    if (!isPrimarySignInFresh(authTime)) {
      throw new CodedHttpException('REAUTH_REQUIRED', 403, REAUTH_REQUIRED);
    }
    try {
      const issued = await this.codes.issue(userId, codeChallenge);
      return { code: issued.code, expiresAt: issued.expiresAt.toISOString() };
    } catch (err) {
      this.logger.error(`extension code store unavailable: ${errorText(err)}`);
      throw new ServiceUnavailableException();
    }
  }

  /**
   * Trades a code and its verifier for a brand-new session.
   *
   * The code is spent before the verifier is checked, on purpose: one attempt
   * per code, so guessing verifiers against a stolen code gets exactly one try.
   */
  async redeem(code: string, codeVerifier: string): Promise<AuthSession> {
    const entry = await this.spend(code);
    if (!entry || !verifierMatches(codeVerifier, entry.codeChallenge)) {
      throw new UnauthorizedException(CODE_REFUSED);
    }

    // The password-change gate, the same one refresh applies. A code is a
    // credential issued by a session; a reset or change after it was minted
    // revoked that session, so redeeming the code must not mint a new 30-day
    // family the revocation never saw.
    //
    // A Postgres fault here propagates as 5xx, like everywhere else in auth;
    // only a missing row or a revoked code is a refusal.
    //
    // And the sessions-revoke gate. A code is minted by an access token, so a
    // thief holding one from a reused family could otherwise trade it for a
    // fresh 30-day family that the revoke never saw.
    const state = await this.users.findAuthStateById(entry.userId);
    if (state === null || isAccessTokenRevoked(entry.issuedAt, state)) {
      throw new UnauthorizedException(CODE_REFUSED);
    }

    const user = await this.users.findById(entry.userId);
    if (!user) throw new UnauthorizedException(CODE_REFUSED);

    // A new refresh family of its own, so signing out of the extension never
    // touches the web session that approved it, and vice versa. Minting it
    // writes to Redis; a fault there is the same 503 as the spend above.
    try {
      return await this.auth.sessionFor(user);
    } catch (err) {
      this.logger.error(
        `could not mint an extension session: ${errorText(err)}`,
      );
      throw new ServiceUnavailableException();
    }
  }

  private async spend(code: string): Promise<ExtensionCodeEntry | null> {
    try {
      return await this.codes.redeem(code);
    } catch (err) {
      this.logger.error(`extension code store unavailable: ${errorText(err)}`);
      throw new ServiceUnavailableException();
    }
  }
}

/**
 * base64url(SHA-256(verifier)) against the stored challenge, in constant time.
 *
 * The length check first is not a timing leak worth having: both sides are
 * fixed at 43 characters by the request schemas, and `timingSafeEqual` throws
 * on unequal lengths rather than answering.
 */
function verifierMatches(codeVerifier: string, codeChallenge: string): boolean {
  const derived = Buffer.from(
    createHash('sha256').update(codeVerifier).digest('base64url'),
  );
  const stored = Buffer.from(codeChallenge);
  return derived.length === stored.length && timingSafeEqual(derived, stored);
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
