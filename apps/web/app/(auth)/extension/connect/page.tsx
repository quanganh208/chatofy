import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { auth } from '@/../auth';
import { ExtensionConnectClient } from '@/components/extension-connect/extension-connect-client';
import { googleConfigured } from '@/config/server-env';
import { getT } from '@/i18n/server';
import { isCodeChallenge, loginReturningTo } from '@/lib/extension-sign-in';
import { isLiveSession } from '@/lib/session-guard';

/**
 * Kept out of search results the way `/invite` is: the extension opens it with a
 * per-attempt challenge in the URL, so there is nothing here for a search engine. Not
 * in `robots.txt` either, for the token-page rule in `docs/ux-ax-review-checklist.md`
 * — a disallowed page's `noindex` is never read.
 */
export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('web.meta.extensionConnect'), robots: { index: false, follow: false } };
}

/**
 * Where the browser extension sends someone to sign it in.
 *
 * In order: no usable challenge means the page was not opened by the extension, and
 * nothing here can help until it is; signed out goes to `/login`, which comes back
 * here with the same challenge (`proxy.ts` leaves this route open, so the page does
 * that itself); signed in is the confirm step. The challenge is checked before the
 * sign-in redirect so a stray visit is never asked to sign in for nothing.
 *
 * No card, like `/invite`: the page answers one question, whether to connect, and its
 * only filled control is Connect.
 */
export default async function ExtensionConnectPage({
  searchParams,
}: {
  searchParams: Promise<{ challenge?: string | string[]; error?: string | string[] }>;
}) {
  const { challenge: raw, error } = await searchParams;
  // A repeated `?challenge=` arrives as an array; no extension sends one.
  const challenge = typeof raw === 'string' ? raw : undefined;
  const t = await getT();

  if (!isCodeChallenge(challenge)) {
    return (
      <>
        <h1 className="text-title font-display font-light tracking-tight">
          {t('web.extensionConnect.title')}
        </h1>
        <p role="status" className="text-prose" data-extension-connect="missing-challenge">
          {t('web.extensionConnect.missingChallenge')}
        </p>
      </>
    );
  }

  const session = await auth();
  if (!isLiveSession(session)) redirect(loginReturningTo(challenge));

  return (
    <ExtensionConnectClient
      email={session?.user?.email ?? ''}
      challenge={challenge}
      googleSignIn={googleConfigured}
      // Set by `auth.ts` when a Google re-auth started here was refused. Only the
      // two values it writes are honoured; anything else is ignored.
      reauthError={error === 'google' || error === 'server' ? error : undefined}
    />
  );
}
