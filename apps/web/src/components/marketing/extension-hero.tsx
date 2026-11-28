import { Download } from 'lucide-react';
import { Button } from '@chatofy/ui/react';
import { getLocale, getT } from '@/i18n/server';
import { releaseMetaLine } from '@/lib/extension-page-content';
import { EXTENSION_RELEASES_PAGE, type ExtensionReleaseLookup } from '@/lib/extension-release';

/** Inline text links on the extension page: ink, underlined, with the shared focus ring. */
export const EXTENSION_LINK_CLASS =
  'text-foreground hover:text-prose focus-visible:ring-ring/50 rounded-sm font-medium underline underline-offset-4 focus-visible:ring-[3px] focus-visible:outline-none';

/**
 * The top of `/extension`: what it does, why it is a download rather than a store
 * listing, and the one ask.
 *
 * **The Download button exists only when there is something to download.** Before the
 * first release, or while GitHub cannot be asked, the page says which of the two it is
 * instead of drawing a button that leads back to this page. That makes the hero's filled
 * control count one or zero, never two (`accent-budget.spec.tsx` holds all three states).
 *
 * The button is a plain anchor to `/extension/download`, not a `Link`: it is a redirect
 * to a zip, and a prefetching `Link` would ask GitHub for nothing on every hover.
 *
 * "Not in the Chrome Web Store" is set as a ruled paragraph, like `/pricing`'s notice:
 * it is the fact that explains everything below it (the zip, Developer mode, updating
 * by hand), so it is read before the button rather than discovered after.
 */
export async function ExtensionHero({ lookup }: { lookup: ExtensionReleaseLookup }) {
  const [t, locale] = await Promise.all([getT(), getLocale()]);

  return (
    <section className="flex flex-col gap-6 py-16 lg:py-24">
      <h1 className="text-display font-display max-w-[16ch] font-light tracking-tight text-balance">
        {t('web.extensionPage.title')}
      </h1>
      <p className="text-prose text-body max-w-prose">{t('web.extensionPage.intro')}</p>
      <p className="text-body text-foreground border-border max-w-prose border-l-2 pl-4 font-medium">
        {t('web.extensionPage.notInStore')}
      </p>

      {lookup.status === 'found' ? (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            <Button asChild size="lg" className="rounded-full">
              <a href="/extension/download">
                <Download aria-hidden />
                {t('web.extensionPage.download')}
              </a>
            </Button>
            <a href={lookup.release.releaseUrl} className={EXTENSION_LINK_CLASS}>
              {t('web.extensionPage.releaseNotes')}
            </a>
          </div>
          <p className="text-hint text-muted-foreground">
            {releaseMetaLine(t, locale, lookup.release)}
          </p>
        </div>
      ) : (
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

      <p className="text-hint text-muted-foreground max-w-prose">
        {t('web.extensionPage.browsers')}
      </p>
    </section>
  );
}
