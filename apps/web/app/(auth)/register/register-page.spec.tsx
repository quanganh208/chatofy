// @vitest-environment happy-dom
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * `/register` carries its `?next=` back to `/login`, so someone sent to sign in from
 * a deep link (the extension connect page above all) who opens Create account and
 * then remembers they have one still lands where the sign-in was sent from.
 */
async function loadPage(searchParams: { next?: string } = {}) {
  vi.resetModules();
  vi.doMock('@/config/server-env', () => ({
    serverEnv: { AUTH_SECRET: 'test-secret' },
    googleConfigured: false,
  }));
  vi.doMock('@/../auth', () => ({ auth: () => Promise.resolve(null) }));
  vi.doMock('next/navigation', () => ({
    redirect: () => {
      throw new Error('redirect should not run for a signed-out visitor');
    },
    useSearchParams: () => new URLSearchParams(),
  }));
  vi.doMock('next-auth/react', () => ({ signIn: vi.fn() }));
  vi.doMock('@/i18n/server', async () => {
    const { createTranslator, en } = await import('@chatofy/i18n');
    return { getT: () => Promise.resolve(createTranslator(en)) };
  });

  const { default: RegisterPage } = await import('./page');
  const { LocaleProvider } = await import('@/i18n/provider');
  return renderToStaticMarkup(
    <LocaleProvider>
      {await RegisterPage({ searchParams: Promise.resolve(searchParams) })}
    </LocaleProvider>,
  );
}

afterEach(() => {
  vi.doUnmock('@/config/server-env');
  vi.doUnmock('@/../auth');
  vi.doUnmock('next/navigation');
  vi.doUnmock('next-auth/react');
  vi.doUnmock('@/i18n/server');
});

describe('the register page', () => {
  it('carries next back to Sign in', async () => {
    const next = '/extension/connect?challenge=abc';
    const html = await loadPage({ next });
    expect(html).toContain(`href="/login?next=${encodeURIComponent(next)}"`);
  });

  it('links to a bare Sign in without a next', async () => {
    const html = await loadPage();
    expect(html).toContain('href="/login"');
  });

  it('never carries a next that would leave the origin', async () => {
    const html = await loadPage({ next: '//evil.example' });
    expect(html).not.toContain('evil.example');
  });
});
