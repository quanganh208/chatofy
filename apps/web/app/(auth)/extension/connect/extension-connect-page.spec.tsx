// @vitest-environment happy-dom
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { en } from '@chatofy/i18n';

/**
 * `/extension/connect` decides three things on the server, in this order: whether
 * the extension opened it (a well-formed challenge), whether someone is signed in
 * (else `/login`, coming back here), and only then the confirm step.
 */
const CHALLENGE = 'Zz0-_'.repeat(8) + 'abc';

class Redirected extends Error {
  constructor(readonly to: string) {
    super(`redirect ${to}`);
  }
}

async function loadPage(
  session: unknown,
  query: { challenge?: string | string[]; error?: string | string[] },
) {
  vi.resetModules();
  vi.doMock('@/../auth', () => ({ auth: () => Promise.resolve(session) }));
  vi.doMock('next/navigation', () => ({
    redirect: (to: string) => {
      throw new Redirected(to);
    },
  }));
  vi.doMock('next-auth/react', () => ({ signOut: vi.fn() }));
  vi.doMock('@/clients/api-client', () => ({ authedFetch: vi.fn() }));
  vi.doMock('@/config/server-env', () => ({ googleConfigured: true }));
  vi.doMock('@/i18n/server', async () => {
    const { createTranslator, en } = await import('@chatofy/i18n');
    return { getT: () => Promise.resolve(createTranslator(en)) };
  });

  const page = await import('./page');
  const { LocaleProvider } = await import('@/i18n/provider');
  const element = await page.default({ searchParams: Promise.resolve(query) });
  return {
    html: renderToStaticMarkup(<LocaleProvider>{element}</LocaleProvider>),
    metadata: await page.generateMetadata(),
  };
}

afterEach(() => {
  vi.doUnmock('@/../auth');
  vi.doUnmock('next/navigation');
  vi.doUnmock('next-auth/react');
  vi.doUnmock('@/clients/api-client');
  vi.doUnmock('@/config/server-env');
  vi.doUnmock('@/i18n/server');
});

const SIGNED_IN = { user: { id: 'u1', email: 'reader@example.com' } };

describe('the extension connect page', () => {
  it('is kept out of search results', async () => {
    const { metadata } = await loadPage(SIGNED_IN, {});
    expect(metadata.title).toBe(en['web.meta.extensionConnect']);
    expect(metadata.robots).toEqual({ index: false, follow: false });
  });

  it.each([
    ['no challenge', {}],
    ['a malformed challenge', { challenge: 'short' }],
    ['a repeated challenge', { challenge: [CHALLENGE, CHALLENGE] }],
  ])('asks to start from the extension on %s, without a Connect', async (_label, query) => {
    const { html } = await loadPage(SIGNED_IN, query);
    expect(html).toContain('data-extension-connect="missing-challenge"');
    expect(html).toContain(en['web.extensionConnect.missingChallenge']);
    expect(html).not.toContain('id="extension-connect"');
  });

  it('does not send a stray visit to sign in', async () => {
    await expect(loadPage(null, {})).resolves.toBeTruthy();
  });

  it.each([
    ['signed out', null],
    ['a session that can no longer renew', { ...SIGNED_IN, error: 'RefreshTokenError' }],
  ])('sends %s to /login, coming back here with the same challenge', async (_label, session) => {
    const outcome = await loadPage(session, { challenge: CHALLENGE }).catch((err: unknown) => err);
    if (!(outcome instanceof Redirected)) throw new Error('expected a redirect');
    const login = new URL(outcome.to, 'https://chatofy.example');
    expect(login.pathname).toBe('/login');
    expect(login.searchParams.get('next')).toBe(`/extension/connect?challenge=${CHALLENGE}`);
  });

  it('confirms the signed-in account', async () => {
    const { html } = await loadPage(SIGNED_IN, { challenge: CHALLENGE });
    expect(html).toContain('data-extension-connect="confirm"');
    expect(html).toContain('reader@example.com');
    expect(html).toContain('id="extension-connect"');
  });

  it('opens on the re-auth step with the reason after a refused Google re-auth', async () => {
    const { html } = await loadPage(SIGNED_IN, { challenge: CHALLENGE, error: 'google' });
    expect(html).toContain('data-extension-connect="reauth"');
    const doc = new DOMParser().parseFromString(html, 'text/html');
    expect(doc.querySelector('#extension-reauth-error')?.textContent).toBe(
      en['web.extensionConnect.reauthGoogleRefused'],
    );
    expect(doc.querySelector('#extension-reauth-google')).not.toBeNull();
  });

  it('ignores an error value auth.ts never writes', async () => {
    const { html } = await loadPage(SIGNED_IN, { challenge: CHALLENGE, error: 'toString' });
    expect(html).toContain('data-extension-connect="confirm"');
  });
});
