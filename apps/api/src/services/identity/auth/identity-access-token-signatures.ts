import { Logger } from '@nestjs/common';
import type { JwtService } from '@nestjs/jwt';

import type { AccessTokenSignatureVerifier } from '../../../libs/auth-guard/access-token-claims';
import {
  claimedAlg,
  verifyEdDsaSignature,
} from '../../../libs/auth-guard/eddsa-signature';
import type { AccessTokenKeyring } from './access-token-keyring';

/** How often the count of HS256 tokens still accepted is logged, at most. */
const HS256_REPORT_INTERVAL_MS = 10 * 60_000;

/**
 * Identity's signature check during the move off HS256: an EdDSA token
 * against identity's own public key, an HS256 token against AUTH_JWT_SECRET.
 *
 * The two branches never share a key. The header only chooses WHICH branch
 * runs; each branch then pins its algorithm and uses its own key, so a token
 * whose header lies (an EdDSA token relabelled HS256 and "signed" with the
 * public key, `none`, HS384 under the same secret) fails in the branch it
 * picked. Only identity runs this; every other service accepts EdDSA alone.
 *
 * The HS256 branch is temporary; `noteAccepted` logs how much it is still
 * used, so the change that removes it can point at a window with none.
 */
export class IdentityAccessTokenSignatures implements AccessTokenSignatureVerifier {
  private readonly logger = new Logger('AccessTokenVerify');
  private hs256Accepted = 0;
  private hs256ReportedAt = 0;

  constructor(
    private readonly jwt: JwtService,
    private readonly keyring: AccessTokenKeyring,
  ) {}

  async verifySignature(token: string): Promise<unknown> {
    const alg = claimedAlg(token);
    if (alg === 'EdDSA') {
      const key = this.keyring.signingKey;
      if (!key) throw new Error('no EdDSA key configured');
      return verifyEdDsaSignature(token, (kid) =>
        kid === key.kid ? key.publicKey : null,
      );
    }
    if (alg === 'HS256') {
      // Time claims are checked after, by the shared rule, for both algs.
      const payload = await this.jwt.verifyAsync<object>(token, {
        algorithms: ['HS256'],
        ignoreExpiration: true,
      });
      return payload;
    }
    throw new Error('unsupported alg');
  }

  /**
   * Called once a token has passed EVERYTHING (signature, claims,
   * revocation), so the count is of HS256 tokens identity really let in —
   * the number the change removing HS256 has to see reach zero. Silent while
   * identity still signs HS256: then every token is HS256 and the count says
   * nothing.
   */
  noteAccepted(token: string): void {
    if (this.keyring.signAlg !== 'EdDSA' || claimedAlg(token) !== 'HS256') {
      return;
    }
    this.hs256Accepted += 1;
    const now = Date.now();
    if (now - this.hs256ReportedAt < HS256_REPORT_INTERVAL_MS) return;
    this.logger.log(
      `accepted ${this.hs256Accepted} HS256 access token(s) since the last report`,
    );
    this.hs256Accepted = 0;
    this.hs256ReportedAt = now;
  }
}
