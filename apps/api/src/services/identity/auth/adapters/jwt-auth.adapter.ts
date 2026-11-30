import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { UsersService } from '../../users/users.service';
import { verifyAccessToken } from '../../../../libs/auth-guard/verify-access-token';
import {
  AuthAdapter,
  AuthClaims,
  IssueTokenOptions,
  UserIdentity,
} from '../../../../libs/auth-guard/auth-adapter.interface';

/**
 * The API as its own identity provider: it signs the access tokens it later
 * verifies, so nothing about a request depends on reaching an external service.
 *
 * `issueToken` is the optional member the interface always described as "only
 * for providers that issue tokens themselves (e.g. custom JWT)" — this is that
 * provider.
 *
 * Tokens carry `sub` and, for a session that has one, `auth_time` — the instant
 * of its last primary sign-in, a fact about the SESSION rather than the user,
 * which is why it may live in the token. Every other fact about a user is one
 * lookup away and can change while a token is live; copying it into a
 * seven-day credential would mean serving a stale name or, worse, a
 * stale email long after the row moved on.
 */
@Injectable()
export class JwtAuthAdapter implements AuthAdapter {
  constructor(
    private readonly jwt: JwtService,
    private readonly users: UsersService,
  ) {}

  /**
   * Rejects anything that is not a live, correctly signed, unrevoked token,
   * reading the revocation state from identity's own repository. The rule
   * itself is `verifyAccessToken`, shared with every other service.
   * `JwtAuthGuard` and the gateways' upgrade check both route through here.
   */
  verifyToken(token: string): Promise<AuthClaims> {
    return verifyAccessToken(this.jwt, token, (id) =>
      this.users.findAuthStateById(id),
    );
  }

  /**
   * Resolve a verified subject to a full identity.
   *
   * Distinct from the revocation read in `verifyToken`, which every caller
   * already pays: that one answers "is this token still good" from two columns,
   * this one answers "who is this" and returns a profile. Kept because
   * `AuthAdapter` is the provider-agnostic seam and a hosted provider would
   * implement it.
   */
  async getUser(userId: string): Promise<UserIdentity> {
    const user = await this.users.findById(userId);
    if (!user) throw new UnauthorizedException('Invalid token');
    return {
      id: user.id,
      email: user.email,
      ...(user.name === undefined ? {} : { name: user.name }),
    };
  }

  /**
   * Signs an access token. Lifetime comes from JwtModule's registration.
   *
   * An explicit `iat` is honoured by `jsonwebtoken`, which measures `exp` from
   * it, and nothing here rejects one up to a second ahead of the clock — verify
   * checks `iat` only when a `maxAge` is set, and none is.
   */
  async issueToken(userId: string, opts?: IssueTokenOptions): Promise<string> {
    return this.jwt.signAsync({
      sub: userId,
      ...(opts?.issuedAtSeconds === undefined
        ? {}
        : { iat: opts.issuedAtSeconds }),
      ...(opts?.authTimeSeconds === undefined
        ? {}
        : { auth_time: opts.authTimeSeconds }),
    });
  }
}
