import Link from 'next/link';
import { Button } from '@chatofy/ui/react';
import { auth } from '@/../auth';
import { getT } from '@/i18n/server';
import { cn } from '@/lib/utils';
import { Brand } from './brand';
import { MEASURE } from './measures';
import { ConnectedThemeToggle } from './theme-toggle-connected';
import { LocaleSwitcher } from './locale-switcher';
import { MarketingMenu, type MarketingMenuLink } from './marketing-menu';
import { isLiveSession } from '@/lib/session-guard';

/**
 * The public header.
 *
 * ## What a signed-in visitor sees
 *
 * One action, not two, and it points at `/translate`. It used to point at a hub, on
 * the reasoning that a returning visitor wants context rather than the translator with
 * nothing around it. The hub was deleted because that context was three cards of
 * readouts standing in front of the only thing anyone came for — so the translator
 * with nothing around it is now exactly the right answer, and the same one
 * `DEFAULT_NEXT` gives. "Sign in" and "Get started" both ask someone to do a thing
 * they have already done, and offering them to a signed-in reader is the small tell that a
 * marketing page was written as if no one ever comes back. The session is read on the
 * SERVER, so the correct pair is in the first byte — a client check would render the
 * signed-out pair and swap it after hydration, which is a visible flicker on the one
 * page most likely to be someone's first impression.
 *
 * **`/` is not redirected for signed-in visitors, and must not be.** The landing page is
 * the shareable address and the one that opens the thesis demo; bouncing it to the app
 * would make it impossible to show. Being signed in changes the button, not the route.
 *
 * ## The section nav, arriving with its sections
 *
 * Five anchors — what it does, how, for whom, what it costs, questions — and each one has
 * an `id` to land on, owned by the section in `components/marketing/`, so an anchor and its
 * target are written in the same change. That was the whole reason the anchors waited for
 * their sections: an anchor to a missing `id` fails the way a dead nav item does, silently
 * and only for the person who clicked it.
 *
 * After the anchors, one page link: `/extension`, which has its own route and guide.
 *
 * Privacy and where it runs are not in this list: each is one scroll from an anchor that
 * is, and both are in the footer, which is where a reader looking for them goes.
 *
 * The mobile sheet arrives with them for the same reason. A sheet holding two buttons
 * that already fit on a phone reveals nothing; a sheet holding five links that do not
 * fit is doing a job.
 *
 * The anchors are absolute (`/#how-it-works`), not bare fragments: the header is also
 * drawn on `/pricing`, where `#how-it-works` would scroll that page looking for a section
 * it does not have. On `/` itself the browser treats `/#…` as a same-document jump.
 */
export async function MarketingHeader() {
  // Neither this nor the footer CTA can loop — they render rather than redirect
  // — but `/` is deliberately open, so on cookie presence alone a dead-session
  // visitor gets a landing page advertising a signed-in state and linking into
  // an app that bounces them straight back out.
  const signedIn = isLiveSession(await auth());
  const t = await getT();

  const links: readonly MarketingMenuLink[] = [
    { href: '/#modes', label: t('web.landing.navModes') },
    { href: '/#how-it-works', label: t('web.landing.navHow') },
    { href: '/#use-cases', label: t('web.landing.navUseCases') },
    { href: '/#pricing', label: t('web.landing.navPricing') },
    { href: '/#faq', label: t('web.landing.navFaq') },
    // A page, not an anchor: the extension has its own guide, and the call apps it runs
    // in are a reason people arrive here at all.
    { href: '/extension', label: t('web.extensionPage.navShort') },
  ];

  return (
    <header className="border-hairline bg-background sticky top-0 z-40 border-b">
      <div className={cn('mx-auto flex w-full items-center gap-4 px-6 py-4', MEASURE.marketing)}>
        <Brand size={32} />

        {/* Hidden below `lg`, where the sheet carries the same five: at `md` the anchors
            and the auth pair do not fit beside the brand in a 768px viewport. Not
            duplicated markup with a media query each — one list, rendered twice. */}
        <nav
          aria-label={t('web.landing.navMenu')}
          className="hidden items-center gap-5 whitespace-nowrap lg:flex"
        >
          {links.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="text-hint text-prose hover:text-foreground focus-visible:ring-ring/50 rounded-sm font-medium focus-visible:ring-[3px] focus-visible:outline-none"
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-2">
          <LocaleSwitcher />
          <ConnectedThemeToggle />
          {signedIn ? (
            <Button
              asChild
              variant="outline"
              size="sm"
              className="hidden rounded-full lg:inline-flex"
            >
              <Link href="/translate/one-way">{t('web.chrome.openApp')}</Link>
            </Button>
          ) : (
            <>
              <Button asChild variant="ghost" size="sm" className="hidden lg:inline-flex">
                <Link href="/login">{t('common.auth.signIn')}</Link>
              </Button>
              {/* Quiet, not filled. The hero's "Start translating" is the one filled
                  control in the first viewport, and a filled button here would be a
                  second one a hand's width above it — two actions that look like the
                  same offer. `accent-budget.spec.tsx` holds this header at zero. */}
              <Button
                asChild
                variant="outline"
                size="sm"
                className="hidden rounded-full lg:inline-flex"
              >
                <Link href="/register">{t('web.chrome.getStarted')}</Link>
              </Button>
            </>
          )}
          <MarketingMenu
            links={links}
            title={t('web.landing.navMenu')}
            signedIn={signedIn}
            actions={{
              openApp: t('web.chrome.openApp'),
              signIn: t('common.auth.signIn'),
              getStarted: t('web.chrome.getStarted'),
            }}
          />
        </div>
      </div>
    </header>
  );
}
