import { Download } from 'lucide-react';
import { Button } from '@chatofy/ui/react';
import { getLocale, getT } from '@/i18n/server';
import { releaseMetaLine } from '@/lib/extension-page-content';
import { EXTENSION_RELEASES_PAGE, type ExtensionReleaseLookup } from '@/lib/extension-release';
import { ExtensionScreenshot } from './extension-screenshot';

/** Inline text links on the extension page: ink, underlined, with the shared focus ring. */
export const EXTENSION_LINK_CLASS =
  'text-foreground hover:text-prose focus-visible:ring-ring/50 rounded-sm font-medium underline underline-offset-4 focus-visible:ring-[3px] focus-visible:outline-none';

/**
 * The top of `/extension`: what it does in one line, why it is a download rather than
 * a store listing, the one ask, and the real popup beside it.
 *
 * **The Download button exists only when there is something to download.** Before the
 * first release, or while GitHub cannot be asked, the page says which of the two it is
 * instead of drawing a button that leads back to this page. That makes the hero's filled
 * control count one or zero, never two (`accent-budget.spec.tsx` holds all three states).
 * "How to install" is a ghost anchor to the steps, drawn in every state: the steps do
 * not depend on a version.
 *
 * The button is a plain anchor to `/extension/download`, not a `Link`: it is a redirect
 * to a zip, and a prefetching `Link` would ask GitHub for nothing on every hover.
 *
 * The popup screenshot sits beside the text from `md`. Below that it would push the
 * install steps a screen further down to show a sign-in form, so it is left out there.
 */
export async function ExtensionHero({ lookup }: { lookup: ExtensionReleaseLookup }) {
  const [t, locale] = await Promise.all([getT(), getLocale()]);

  return (
    <section className="grid items-center gap-12 py-14 md:grid-cols-[minmax(0,1fr)_16rem] lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-20 lg:py-20">
      <div className="flex flex-col gap-6">
        <h1 className="text-display font-display max-w-[16ch] font-light tracking-tight text-balance">
          {t('web.extensionPage.title')}
        </h1>
        <p className="text-prose text-body max-w-prose">{t('web.extensionPage.intro')}</p>
        <p className="text-body text-foreground border-border max-w-prose border-l-2 pl-4 font-medium">
          {t('web.extensionPage.notInStore')}
        </p>

        {lookup.status === 'found' ? null : (
          <p role="status" className="text-body text-foreground max-w-prose">
            {lookup.status === 'none'
              ? t('web.extensionPage.noRelease')
              : t('web.extensionPage.unavailable')}
            {lookup.status === 'unavailable' ? (
              <>
                {' '}
                <a href={EXTENSION_RELEASES_PAGE} className={EXTENSION_LINK_CLASS}>
                  {t('web.extensionPage.onGithub')}
                </a>
              </>
            ) : null}
          </p>
        )}

        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-3">
            {lookup.status === 'found' ? (
              <Button asChild size="lg" className="rounded-full">
                <a href="/extension/download">
                  <Download aria-hidden />
                  {t('web.extensionPage.download')}
                </a>
              </Button>
            ) : null}
            <Button asChild variant="ghost" size="lg" className="rounded-full">
              <a href="#install">{t('web.extensionPage.howToInstall')}</a>
            </Button>
          </div>
          {lookup.status === 'found' ? (
            <p className="text-hint text-muted-foreground flex flex-wrap gap-x-3 gap-y-1">
              <span>{releaseMetaLine(t, locale, lookup.release)}</span>
              <a href={lookup.release.releaseUrl} className={EXTENSION_LINK_CLASS}>
                {t('web.extensionPage.releaseNotes')}
              </a>
            </p>
          ) : null}
        </div>

        <p className="text-hint text-muted-foreground max-w-prose">
          {t('web.extensionPage.browsers')}
        </p>
      </div>

      <ExtensionScreenshot
        shot="popup"
        locale={locale}
        alt={t('web.extensionPage.heroShotAlt')}
        className="hidden md:block"
      />
    </section>
  );
}
