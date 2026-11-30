import { describe, expect, it, vi } from 'vitest';
import { encode } from 'next-auth/jwt';
import { previousRefreshToken, revokeReplacedFamily } from './replaced-session-revocation';

const SECRET = 'a-session-secret-for-this-spec-only-0123456789';

/** A request carrying a session cookie Auth.js itself would have written. */
async function requestWithSession(cookieName: string, token: Record<string, unknown>) {
  const value = await encode({ token, secret: SECRET, salt: cookieName });
  return new Request('http://localhost:3001/api/auth/callback/credentials', {
    headers: { cookie: `${cookieName}=${value}` },
  });
}

describe('previousRefreshToken', () => {
  it.each(['authjs.session-token', '__Secure-authjs.session-token'])(
    'reads the refresh token out of the cookie being replaced (%s)',
    async (name) => {
      const req = await requestWithSession(name, { sub: 'u', refreshToken: 'old-family' });
      await expect(previousRefreshToken(req, SECRET)).resolves.toBe('old-family');
    },
  );

  it('finds nothing on a first sign-in, with no cookie', async () => {
    const req = new Request('http://localhost:3001/api/auth/callback/credentials');
    await expect(previousRefreshToken(req, SECRET)).resolves.toBeUndefined();
  });

  it('finds nothing when there is no request (the RSC path)', async () => {
    await expect(previousRefreshToken(undefined, SECRET)).resolves.toBeUndefined();
  });

  it('reads a cookie it cannot decrypt as none, without throwing', async () => {
    const req = await requestWithSession('authjs.session-token', { refreshToken: 'x' });
    await expect(
      previousRefreshToken(req, 'a-different-secret-entirely-0123456789'),
    ).resolves.toBeUndefined();
  });
});

describe('revokeReplacedFamily', () => {
  it('revokes the family a sign-in replaces', async () => {
    const revoke = vi.fn(() => Promise.resolve());
    await revokeReplacedFamily('old-family', 'new-family', revoke);
    expect(revoke).toHaveBeenCalledWith('old-family');
  });

  it.each([
    ['there was no previous family', undefined],
    ['the cookie already holds the new family', 'new-family'],
  ])('revokes nothing when %s', async (_label, previous) => {
    const revoke = vi.fn(() => Promise.resolve());
    await revokeReplacedFamily(previous, 'new-family', revoke);
    expect(revoke).not.toHaveBeenCalled();
  });

  it('never fails the sign-in when the revocation fails', async () => {
    const revoke = vi.fn(() => Promise.reject(new Error('api down')));
    await expect(revokeReplacedFamily('old', 'new', revoke)).resolves.toBeUndefined();
  });
});
