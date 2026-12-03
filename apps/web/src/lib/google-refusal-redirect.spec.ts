import { describe, expect, it } from 'vitest';
import { callbackUrlFromCookies, googleRefusalRedirect } from './google-refusal-redirect';

const CHALLENGE = 'Zz0-_'.repeat(8) + 'abc';
const CONNECT = `http://localhost:3001/extension/connect?challenge=${CHALLENGE}`;

describe('googleRefusalRedirect', () => {
  it.each(['google', 'server'] as const)(
    'sends a refused re-auth back to the connect page with its challenge (%s)',
    (reason) => {
      expect(googleRefusalRedirect(CONNECT, reason)).toBe(
        `/extension/connect?challenge=${CHALLENGE}&error=${reason}`,
      );
    },
  );

  it('accepts a root-relative callback too', () => {
    expect(googleRefusalRedirect(`/extension/connect?challenge=${CHALLENGE}`, 'google')).toBe(
      `/extension/connect?challenge=${CHALLENGE}&error=google`,
    );
  });

  it.each([
    ['no callback at all', undefined],
    ['an ordinary page', 'http://localhost:3001/translate'],
    [
      'the connect page with a malformed challenge',
      'http://localhost:3001/extension/connect?challenge=x',
    ],
    ['the connect page with no challenge', 'http://localhost:3001/extension/connect'],
  ])('falls back to /login for %s', (_label, callbackUrl) => {
    expect(googleRefusalRedirect(callbackUrl, 'google')).toBe('/login?error=google');
  });

  it('rebuilds the path from the challenge, carrying nothing else from the cookie', () => {
    const out = googleRefusalRedirect(`${CONNECT}&next=https://evil.example`, 'google');
    expect(out).toBe(`/extension/connect?challenge=${CHALLENGE}&error=google`);
  });
});

describe('callbackUrlFromCookies', () => {
  it('reads and decodes the callback-url cookie', () => {
    const header = `a=1; authjs.callback-url=${encodeURIComponent(CONNECT)}; b=2`;
    expect(callbackUrlFromCookies(header)).toBe(CONNECT);
  });

  it('prefers the __Secure- name an https deployment sets', () => {
    const header = `authjs.callback-url=other; __Secure-authjs.callback-url=${encodeURIComponent(CONNECT)}`;
    expect(callbackUrlFromCookies(header)).toBe(CONNECT);
  });

  it.each([
    ['no header', undefined],
    ['no such cookie', 'a=1'],
    ['a malformed value', 'authjs.callback-url=%E0%A4%A'],
  ])('answers undefined for %s', (_label, header) => {
    expect(callbackUrlFromCookies(header)).toBeUndefined();
  });
});
