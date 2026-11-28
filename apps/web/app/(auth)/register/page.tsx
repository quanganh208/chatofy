import { Suspense } from 'react';
import type { Metadata } from 'next';
import { AuthLink } from '@/components/auth/auth-link';
import { redirect } from 'next/navigation';
import { Card, CardContent } from '@chatofy/ui/react';
import { auth } from '@/../auth';
import { AuthDivider } from '@/components/auth/auth-divider';
import { RegisterForm } from '@/components/auth/register-form';
import { googleConfigured } from '@/config/server-env';
import { authPathWithNext, DEFAULT_NEXT } from '@/lib/same-origin-path';
import { getT } from '@/i18n/server';
import { isLiveSession } from '@/lib/session-guard';

/**
 * A tab title is a string a person reads, so it comes from the dictionary like every
 * other one. `generateMetadata` rather than a static object because resolving the
 * locale awaits a cookie — see `i18n/server.ts`.
 */
export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('web.meta.register') };
}

/**
 * Mirrors `/login`'s structure exactly: same signed-in redirect, same
 * `googleConfigured` gate, same `Suspense` shape — see `app/login/page.tsx` for
 * why each piece is shaped the way it is. Both pages decide the same thing
 * (whether Google sign-in can work at all) from the same server-side fact, so
 * inventing a second shape here would only be a second place for that decision
 * to drift out of sync with the first.
 */
export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const t = await getT();

  // Already signed in: an account already exists for this session, and
  // registering again would ask the API to begin a flow that ends where this
  // person already is.
  // The predicate rather than truthiness — see `login/page.tsx` for the
  // redirect loop this half of the pair closes.
  if (isLiveSession(await auth())) redirect(DEFAULT_NEXT);

  // Where this visit was headed before it detoured through sign-in. The Google
  // button reads it from the URL itself; the form and the sign-in link get it here.
  const { next } = await searchParams;

  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="text-title font-display font-light tracking-tight">
          {t('web.auth.createAccountHeading')}
        </h1>
        <p className="text-muted-foreground text-prose">{t('web.auth.accountRequired')}</p>
      </div>

      {/* See `app/login/page.tsx`'s comment on this same boundary. Here only
          `GoogleButton` calls `useSearchParams` — `RegisterForm` does not — but one
          child needing it is what makes the boundary required. */}
      <Suspense fallback={null}>
        <Card>
          <CardContent className="flex flex-col gap-4">
            {googleConfigured ? <AuthDivider label={t('web.auth.orContinueWithEmail')} /> : null}
            <RegisterForm next={typeof next === 'string' ? next : undefined} />
          </CardContent>
        </Card>
      </Suspense>

      {/* Under the form rather than in a header corner, which is where the old shell put
          it. This is the alternative to the form above it, so it belongs next to the
          form — and the auth layout can no longer carry it anyway: each of these routes
          wants a different return link, and a layout receives nothing from its page. */}
      <p className="text-hint text-center">
        <AuthLink href={authPathWithNext('/login', next)}>
          {t('web.auth.haveAccountPrompt')} {t('common.auth.signIn')}
        </AuthLink>
      </p>
    </>
  );
}
