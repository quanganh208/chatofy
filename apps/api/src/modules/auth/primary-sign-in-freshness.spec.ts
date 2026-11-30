import { describe, expect, it } from 'vitest';
import {
  PRIMARY_SIGN_IN_MAX_AGE_SECONDS,
  authTimeOf,
  isPrimarySignInFresh,
} from './primary-sign-in-freshness';

describe('primary sign-in freshness', () => {
  const now = 1_800_000_000;

  it('is ten minutes', () => {
    expect(PRIMARY_SIGN_IN_MAX_AGE_SECONDS).toBe(600);
  });

  it('is fresh up to and including the edge of the window', () => {
    expect(isPrimarySignInFresh(now, now)).toBe(true);
    expect(isPrimarySignInFresh(now - 600, now)).toBe(true);
  });

  it('is stale one second past the window', () => {
    expect(isPrimarySignInFresh(now - 601, now)).toBe(false);
  });

  it('is stale when there is no sign-in time at all', () => {
    expect(isPrimarySignInFresh(undefined, now)).toBe(false);
  });

  it('accepts a stamp a second ahead, as a password change writes', () => {
    expect(isPrimarySignInFresh(now + 1, now)).toBe(true);
  });

  describe('reading the claim', () => {
    it('reads a positive epoch-seconds number', () => {
      expect(authTimeOf({ sub: 'u', auth_time: now })).toBe(now);
    });

    it.each([
      ['absent', undefined],
      ['a string', String(now)],
      ['zero', 0],
      ['negative', -1],
      ['NaN', Number.NaN],
      ['infinite', Number.POSITIVE_INFINITY],
    ])('fails closed on a claim that is %s', (_label, value) => {
      expect(authTimeOf({ sub: 'u', auth_time: value })).toBeUndefined();
    });
  });
});
