import { describe, expect, it } from 'vitest';
import { UnauthorizedException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  PASSWORD_RESET_TOKEN_TTL_SECONDS,
  PurposeTokenService,
  REGISTER_TOKEN_TTL_SECONDS,
  type PendingRegistration,
} from './purpose-token';

const SECRET = 'a-test-secret-long-enough-for-the-schema';

describe('PurposeTokenService', () => {
  // A JwtService keyed with the bare secret: what the API signed HS256 access
  // tokens with before they became EdDSA only, and the first key anyone
  // forging a link would try.
  const jwt = new JwtService({
    secret: SECRET,
    signOptions: { expiresIn: 60 },
  });
  const config = { get: () => SECRET } as unknown as ConfigService<never, true>;
  const tokens = new PurposeTokenService(jwt, config);

  const pending: PendingRegistration = {
    email: 'a@b.com',
    passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$abc$def',
    name: 'A',
    // Carried through the token because no row exists to hold it yet — the row is
    // what redeeming this token creates.
    locale: 'en',
  };

  it('stops the boot without AUTH_JWT_SECRET, naming it', () => {
    const unset = { get: () => undefined } as unknown as ConfigService<
      never,
      true
    >;
    expect(() => new PurposeTokenService(jwt, unset)).toThrow(
      /AUTH_JWT_SECRET must be set/,
    );
  });

  describe('registration tokens', () => {
    it('round-trips the pending account', async () => {
      const token = await tokens.issueRegistration(pending);
      await expect(tokens.readRegistration(token)).resolves.toEqual(pending);
    });

    it('carries no plaintext password', async () => {
      // The password is hashed before the token is minted, so no plaintext
      // leaves the request that typed it — and none rides in a URL.
      const token = await tokens.issueRegistration(pending);
      expect(token).not.toContain('correct horse battery');
      const decoded = jwt.decode<Record<string, unknown>>(token);
      expect(decoded).not.toHaveProperty('password');
    });

    /**
     * A JWT is signed, not encrypted, and this one is the `?token=` of a URL
     * that sits in a mailbox indefinitely. A readable argon2 hash there is
     * offline-crackable by anyone who can read that mail — and the password it
     * recovers most likely opens other sites, which is where the harm lands.
     */
    it('carries no readable password hash', async () => {
      const token = await tokens.issueRegistration(pending);

      expect(token).not.toContain(pending.passwordHash);
      const decoded = jwt.decode<Record<string, unknown>>(token);
      expect(decoded).not.toHaveProperty('passwordHash');
      expect(JSON.stringify(decoded)).not.toContain(pending.passwordHash);
    });

    /**
     * The seal is authenticated, not just hidden. Re-signed with the REAL
     * registration key, so the signature check passes and only GCM's tag stands
     * between a rewritten hash and an account created with it — which would let
     * anyone holding a link create the account under a password of their own.
     */
    it('refuses a token whose sealed hash has been tampered with', async () => {
      const token = await tokens.issueRegistration(pending);
      const claims = jwt.decode<Record<string, unknown>>(token);

      const sealed = String(claims.sealedPasswordHash).split('.');
      // The ciphertext itself is altered, not the text it is written in.
      // base64url's last character carries only part of a byte — the sealed hash
      // is 38 bytes, so two of that character's bits are padding the encoder
      // zeroes out, and rewriting only those decodes to the identical
      // ciphertext. Editing the last character was therefore no tamper at all
      // whenever it was already `A`, and the test failed about one run in
      // sixteen for the least alarming reason available: the seal opened a token
      // nobody had actually forged.
      const body = Buffer.from(sealed[2] ?? '', 'base64url');
      body.writeUInt8(body.readUInt8(0) ^ 0x01, 0);
      sealed[2] = body.toString('base64url');

      // `exp`/`iat` are dropped so signAsync stamps its own rather than
      // rejecting the ones it already stamped.
      const { exp, iat, ...rest } = claims;
      void exp;
      void iat;
      const forged = await jwt.signAsync(
        { ...rest, sealedPasswordHash: sealed.join('.') },
        { secret: `${SECRET}:register:` },
      );

      await expect(tokens.readRegistration(forged)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    });

    it('expires', async () => {
      const token = await tokens.issueRegistration(pending);
      const { exp, iat } = jwt.decode<{ exp: number; iat: number }>(token);
      expect(exp - iat).toBe(REGISTER_TOKEN_TTL_SECONDS);
    });

    it('refuses a token signed with the bare app secret', async () => {
      // Without the `:register:` infix this would verify. The infix is what
      // stops one flow's token being spendable in another.
      const forged = await jwt.signAsync({ ...pending, purpose: 'register' });
      await expect(tokens.readRegistration(forged)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    });

    /**
     * Signed with the RIGHT key, so only the algorithm is wrong. Without a
     * pinned list the verifier accepts any HMAC alg for a string secret, so
     * this token would redeem.
     */
    it('refuses a token signed with an algorithm other than HS256', async () => {
      const real = await tokens.issueRegistration(pending);
      const { exp, iat, ...claims } = jwt.decode<Record<string, unknown>>(real);
      void exp;
      void iat;
      const forged = await jwt.signAsync(claims, {
        secret: `${SECRET}:register:`,
        algorithm: 'HS512',
      });
      await expect(tokens.readRegistration(forged)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    });

    it('refuses a reset token presented as a verification link', async () => {
      const reset = await tokens.issuePasswordReset('user_1', null);
      await expect(tokens.readRegistration(reset)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    });

    it('refuses garbage without throwing anything else', async () => {
      await expect(tokens.readRegistration('not-a-jwt')).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    });
  });

  describe('password reset tokens', () => {
    const hash = '$argon2id$v=19$m=65536,t=3,p=4$xyz$uvw';

    it('round-trips the subject under the hash it was minted for', async () => {
      const token = await tokens.issuePasswordReset('user_1', hash);
      await expect(tokens.verifyPasswordReset(token, hash)).resolves.toBe(
        'user_1',
      );
    });

    it('dies the moment the password changes', async () => {
      // Single use, a second reset, and a superseded link are all this one
      // fact: the new hash derives a different key, and no outstanding token
      // verifies under it. No token table has to be kept in step.
      const token = await tokens.issuePasswordReset('user_1', hash);
      await expect(
        tokens.verifyPasswordReset(token, '$argon2-a-different-hash'),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('expires in half an hour', async () => {
      const token = await tokens.issuePasswordReset('user_1', hash);
      const { exp, iat } = jwt.decode<{ exp: number; iat: number }>(token);
      expect(exp - iat).toBe(PASSWORD_RESET_TOKEN_TTL_SECONDS);
    });

    it('names its subject before it is trusted, and only for the lookup', async () => {
      const token = await tokens.issuePasswordReset('user_1', hash);
      expect(tokens.unverifiedSubject(token)).toBe('user_1');
      expect(tokens.unverifiedSubject('not-a-jwt')).toBeNull();
    });

    /**
     * The collapse the `:pwreset:` infix exists to prevent, tested for the row
     * that actually reaches it.
     *
     * A row with a null `passwordHash` — every Google-first account — would
     * derive `AUTH_JWT_SECRET` itself under a naive `secret + (hash ?? '')`
     * scheme. That is the key the API once signed HS256 access tokens with, so
     * such a token would redeem as a reset token for whoever it names, and a
     * reset token would verify as one.
     */
    describe('a null-passwordHash row', () => {
      it('does not accept an access token as a reset token', async () => {
        const accessToken = await jwt.signAsync({ sub: 'user_1' });
        await expect(
          tokens.verifyPasswordReset(accessToken, null),
        ).rejects.toBeInstanceOf(UnauthorizedException);
      });

      it('does not mint a reset token that verifies as an access token', async () => {
        const reset = await tokens.issuePasswordReset('user_1', null);
        await expect(jwt.verifyAsync(reset)).rejects.toBeDefined();
      });

      it('still gets a working reset token of its own', async () => {
        // Reset is deliberately open to these rows, so this path is normal use.
        const reset = await tokens.issuePasswordReset('user_1', null);
        await expect(tokens.verifyPasswordReset(reset, null)).resolves.toBe(
          'user_1',
        );
      });
    });

    it('refuses a reset token signed with an algorithm other than HS256', async () => {
      const forged = await jwt.signAsync(
        { sub: 'user_1', purpose: 'pwreset' },
        { secret: `${SECRET}:pwreset:`, algorithm: 'HS384' },
      );
      await expect(
        tokens.verifyPasswordReset(forged, null),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('refuses a verification link presented as a reset token', async () => {
      const registration = await tokens.issueRegistration(pending);
      await expect(
        tokens.verifyPasswordReset(registration, null),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });
  });
});
