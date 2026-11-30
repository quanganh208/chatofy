import { describe, expect, it } from 'vitest';

import { checkAccessTokenClaims } from './access-token-claims';

const NOW = 1_800_000_000;
const live = { sub: 'user_1', iat: NOW - 10, exp: NOW + 890 };

describe('checkAccessTokenClaims', () => {
  it('passes a live token and returns its claims', () => {
    expect(checkAccessTokenClaims({ ...live, auth_time: 5 }, {}, NOW)).toEqual({
      ...live,
      auth_time: 5,
    });
  });

  it('refuses at exp exactly, as jsonwebtoken did', () => {
    expect(() =>
      checkAccessTokenClaims({ ...live, exp: NOW }, {}, NOW),
    ).toThrow();
    expect(() =>
      checkAccessTokenClaims({ ...live, exp: NOW + 1 }, {}, NOW),
    ).not.toThrow();
  });

  it('accepts an iat a second ahead of the clock (a refreshed session)', () => {
    expect(() =>
      checkAccessTokenClaims({ ...live, iat: NOW + 1 }, {}, NOW),
    ).not.toThrow();
  });

  it.each([
    ['no sub', { iat: NOW, exp: NOW + 60 }],
    ['empty sub', { ...live, sub: '' }],
    ['numeric sub', { ...live, sub: 7 }],
    ['no exp', { sub: 'u', iat: NOW }],
    ['no iat', { sub: 'u', exp: NOW + 60 }],
    ['string exp', { ...live, exp: String(NOW + 60) }],
    ['nbf in the future', { ...live, nbf: NOW + 5 }],
    ['an array', [live]],
    ['null', null],
  ])('refuses %s', (_label, payload) => {
    expect(() => checkAccessTokenClaims(payload, {}, NOW)).toThrow();
  });

  describe('expiredUpTo', () => {
    const opts = { expiredUpTo: { maxAgeSeconds: 3600 } };

    it('accepts an expired token younger than the age bound', () => {
      expect(() =>
        checkAccessTokenClaims(
          { sub: 'u', iat: NOW - 3599, exp: NOW - 2699 },
          opts,
          NOW,
        ),
      ).not.toThrow();
    });

    it('refuses one at or past the age bound', () => {
      expect(() =>
        checkAccessTokenClaims(
          { sub: 'u', iat: NOW - 3600, exp: NOW - 2700 },
          opts,
          NOW,
        ),
      ).toThrow();
    });

    it('still requires iat', () => {
      expect(() =>
        checkAccessTokenClaims({ sub: 'u', exp: NOW - 10 }, opts, NOW),
      ).toThrow();
    });
  });
});
