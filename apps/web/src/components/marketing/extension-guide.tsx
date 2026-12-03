import Link from 'next/link';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@chatofy/ui/react';
import { getLocale, getT } from '@/i18n/server';
import {
  EXTENSION_INSTALL_STEPS,
  EXTENSION_MANUAL_UPDATE_STEPS,
  EXTENSION_USE_STEPS,
  popupLabels as popupLabelsOf,
} from '@/lib/extension-page-content';
import { EXTENSION_LINK_CLASS } from './extension-hero';
import { ExtensionScreenshot } from './extension-screenshot';
import { Section } from './section';

/**
 * The anchors on `/extension`, in page order. The page nav and every `Section` id read
 * this one list, so a link cannot point at a section that is not there.
 */
export const EXTENSION_SECTIONS = [
  'install',
  'use',
  'update',
  'permissions',
  'troubleshooting',
] as const;

/**
 * Closed accordion panels stay in the markup (`forceMount`) but out of view, as in the
 * landing FAQ: the server-rendered page still carries every answer for crawlers.
 */
export const DISCLOSURE_ITEM_CLASS =
  'border-hairline [&>[data-slot=accordion-content][data-state=closed]]:hidden';

/**
 * A numbered sequence. The ordinal is the content — these are done in order — so it is
 * an `ol`, and the number is drawn beside the text rather than as a marker that wraps
 * under it.
 */
export function Steps({ steps }: { steps: React.ReactNode[] }) {
  return (
    <ol className="flex flex-col gap-6">
      {steps.map((step, index) => (
        <li key={index} className="grid grid-cols-[2.25rem_minmax(0,1fr)] gap-x-4">
          <span
            aria-hidden
            className="border-hairline font-display text-body text-muted-foreground flex size-9 items-center justify-center rounded-full border"
          >
            {index + 1}
          </span>
          <div className="text-prose text-body flex max-w-prose flex-col gap-2 pt-1.5 break-words">
            {step}
          </div>
        </li>
      ))}
    </ol>
  );
}

/** The in-page contents, under the hero. A list of anchors, not a second header. */
export async function ExtensionPageNav() {
  const t = await getT();
  const labels: Record<(typeof EXTENSION_SECTIONS)[number], string> = {
    install: t('web.extensionPage.installTitle'),
    use: t('web.extensionPage.useTitle'),
    update: t('web.extensionPage.updateTitle'),
    permissions: t('web.extensionPage.permissionsTitle'),
    troubleshooting: t('web.extensionPage.troubleTitle'),
  };
  return (
    <nav aria-label={t('web.extensionPage.onThisPage')} className="border-hairline border-y py-4">
      <ul className="flex flex-wrap gap-x-6 gap-y-2">
        {EXTENSION_SECTIONS.map((id) => (
          <li key={id}>
            <a
              href={`#${id}`}
              className="text-body text-prose hover:text-foreground focus-visible:ring-ring/50 rounded-sm focus-visible:ring-[3px] focus-visible:outline-none"
            >
              {labels[id]}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/**
 * Install, use and update: the three sequences a reader follows in order.
 *
 * Install sits beside the real chrome://extensions screenshot, the one screen whose
 * buttons the steps name. Use keeps its steps on the left and the side notes (Facebook,
 * translating your own voice, credits) on the right, so the steps read as one short run.
 * Update leads with the popup's button and folds the by-hand path away: it is only for
 * versions older than the button, and for anyone who prefers it.
 */
export async function ExtensionGuide() {
  const [t, locale] = await Promise.all([getT(), getLocale()]);
  const popupLabels = popupLabelsOf(t);
  const [useFirst, ...useRest] = EXTENSION_USE_STEPS;

  return (
    <>
      <Section
        id="install"
        title={t('web.extensionPage.installTitle')}
        description={t('web.extensionPage.installBody')}
      >
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-16">
          <Steps steps={EXTENSION_INSTALL_STEPS.map((key) => t(key))} />
          <ExtensionScreenshot
            shot="extensions"
            locale={locale}
            alt={t('web.extensionPage.installShotAlt')}
            className="lg:self-start"
          />
        </div>
      </Section>

      <Section id="use" title={t('web.extensionPage.useTitle')}>
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-16">
          <Steps
            steps={[
              <>
                <p>{t(useFirst)}</p>
                <p>
                  <Link href="/register" className={EXTENSION_LINK_CLASS}>
                    {t('web.extensionPage.useNoAccount')}
                  </Link>
                </p>
              </>,
              ...useRest.map((key) => t(key, popupLabels)),
            ]}
          />
          <div className="border-hairline flex max-w-prose flex-col gap-6 border-t pt-6 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-8">
            <div className="flex flex-col gap-2">
              <h3 className="text-heading font-display tracking-tight">
                {t('web.extensionPage.useVoiceTitle')}
              </h3>
              <p className="text-prose text-body">
                {t('web.extensionPage.useVoiceBody', popupLabels)}
              </p>
            </div>
            <p className="text-prose text-body">{t('web.extensionPage.useFacebook')}</p>
            <p className="text-prose text-body">
              {t('web.extensionPage.useCredits')}{' '}
              <Link href="/pricing" className={EXTENSION_LINK_CLASS}>
                {t('web.extensionPage.usePricing')}
              </Link>
            </p>
          </div>
        </div>
      </Section>

      <Section id="update" title={t('web.extensionPage.updateTitle')}>
        <div className="flex max-w-3xl flex-col gap-6">
          <p className="text-heading font-display text-foreground tracking-tight text-pretty">
            {t('web.extensionPage.updateLead')}
          </p>
          <p className="text-prose text-body max-w-prose">
            {t('web.extensionPage.updateFirstVersion')}
          </p>
          <Accordion type="single" collapsible className="border-hairline border-t">
            <AccordionItem value="manual" className={DISCLOSURE_ITEM_CLASS}>
              <AccordionTrigger className="text-body py-5 hover:no-underline">
                {t('web.extensionPage.updateManualTitle')}
              </AccordionTrigger>
              <AccordionContent forceMount className="flex flex-col gap-6 pb-6">
                <Steps steps={EXTENSION_MANUAL_UPDATE_STEPS.map((key) => t(key))} />
                <p className="text-prose text-body max-w-prose">
                  {t('web.extensionPage.updateSameFolder', popupLabels)}
                </p>
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        </div>
      </Section>
    </>
  );
}
