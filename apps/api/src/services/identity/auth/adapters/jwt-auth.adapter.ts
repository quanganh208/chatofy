import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { CompactSign } from 'jose';
import { AccessTokenKeyring } from '../access-token-keyring';
import { ACCESS_TOKEN_TTL_SECONDS } from '../auth.service';
import { IdentityAccessTokenSignatures } from '../identity-access-token-signatures';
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
  private readonly signatures: IdentityAccessTokenSignatures;

  constructor(
    private readonly jwt: JwtService,
    private readonly users: UsersService,
    private readonly keyring: AccessTokenKeyring,
  ) {
    this.signatures = new IdentityAccessTokenSignatures(jwt, keyring);
  }

  /**
   * Rejects anything that is not a live, correctly signed, unrevoked token,
   * reading the revocation state from identity's own repository. The rule
   * itself is `verifyAccessToken`, shared with every other service.
   * `JwtAuthGuard` and the gateways' upgrade check both route through here.
   */
  async verifyToken(token: string): Promise<AuthClaims> {
    const claims = await verifyAccessToken(this.signatures, token, (id) =>
      this.users.findAuthStateById(id),
    );
    this.signatures.noteAccepted(token);
    return claims;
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
   * Signs an access token with the keyring's algorithm: EdDSA under identity's
   * Ed25519 key once one is configured, HS256 under AUTH_JWT_SECRET before.
   *
   * An explicit `iat` is honoured and `exp` is measured from it, on both
   * algorithms. Nothing rejects an `iat` up to a second ahead of the clock —
   * a refresh mints exactly that, and the claim check allows it.
   */
  async issueToken(userId: string, opts?: IssueTokenOptions): Promise<string> {
    const key = this.keyring.signingKey;
    if (this.keyring.signAlg === 'HS256' || !key) {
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
    const iat = opts?.issuedAtSeconds ?? Math.floor(Date.now() / 1000);
    const claims = {
      sub: userId,
      iat,
      ...(opts?.authTimeSeconds === undefined
        ? {}
        : { auth_time: opts.authTimeSeconds }),
      exp: iat + ACCESS_TOKEN_TTL_SECONDS,
    };
    return new CompactSign(new TextEncoder().encode(JSON.stringify(claims)))
      .setProtectedHeader({ alg: 'EdDSA', kid: key.kid, typ: 'JWT' })
      .sign(key.privateKey);
  }
}
