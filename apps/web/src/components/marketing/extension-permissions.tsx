import Link from 'next/link';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@chatofy/ui/react';
import { getT } from '@/i18n/server';
import {
  EXTENSION_PERMISSIONS,
  EXTENSION_TROUBLE,
  popupLabels as popupLabelsOf,
} from '@/lib/extension-page-content';
import { DISCLOSURE_ITEM_CLASS } from './extension-guide';
import { EXTENSION_LINK_CLASS } from './extension-hero';
import { Section } from './section';

/**
 * A reference band: the heading and its note on the left, an accordion on the right,
 * laid out like the landing FAQ. Rows are read one at a time — the permission you are
 * wondering about, the symptom you have — so each answer opens on demand instead of
 * nine paragraphs standing on the page.
 */
function ReferenceSection({
  id,
  title,
  aside,
  children,
}: {
  id: string;
  title: string;
  aside?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Section id={id}>
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] lg:gap-16">
        <div className="flex flex-col gap-3 lg:sticky lg:top-28 lg:self-start">
          <h2 className="text-title font-display font-light tracking-tight text-balance">
            {title}
          </h2>
          {aside}
        </div>
        <Accordion type="multiple" className="border-hairline border-t">
          {children}
        </Accordion>
      </div>
    </Section>
  );
}

/**
 * Permissions, troubleshooting and the privacy note: the half of `/extension` that is
 * read when something needs explaining rather than when installing. No control here is
 * filled; the accordion triggers are plain rows on the page ground.
 */
export async function ExtensionPermissions() {
  const t = await getT();
  const popupLabels = popupLabelsOf(t);

  return (
    <>
      <ReferenceSection
        id="permissions"
        title={t('web.extensionPage.permissionsTitle')}
        aside={
          <>
            <p className="text-prose text-body max-w-prose">
              {t('web.extensionPage.permissionsBody')}
            </p>
            <p className="text-prose text-body max-w-prose break-words">
              {t('web.extensionPage.permissionsOff', popupLabels)}
            </p>
          </>
        }
      >
        {EXTENSION_PERMISSIONS.map(({ name, topic }) => (
          <AccordionItem key={topic} value={topic} className={DISCLOSURE_ITEM_CLASS}>
            <AccordionTrigger className="text-body py-4 hover:no-underline">
              <span className="flex min-w-0 flex-col gap-1">
                <span className="text-foreground font-medium">
                  {t(`web.extensionPage.perm${topic}Label`)}
                </span>
                {name ? (
                  <code className="text-hint text-muted-foreground font-mono font-normal break-all">
                    {name}
                  </code>
                ) : null}
              </span>
            </AccordionTrigger>
            <AccordionContent forceMount className="text-prose max-w-prose pb-5 break-words">
              {t(`web.extensionPage.perm${topic}`, popupLabels)}
            </AccordionContent>
          </AccordionItem>
        ))}
      </ReferenceSection>

      <ReferenceSection id="troubleshooting" title={t('web.extensionPage.troubleTitle')}>
        {EXTENSION_TROUBLE.map((topic) => (
          <AccordionItem key={topic} value={topic} className={DISCLOSURE_ITEM_CLASS}>
            <AccordionTrigger className="text-body py-4 hover:no-underline">
              {t(`web.extensionPage.trouble${topic}Question`)}
            </AccordionTrigger>
            <AccordionContent forceMount className="text-prose max-w-prose pb-5 break-words">
              {t(`web.extensionPage.trouble${topic}Answer`, popupLabels)}
            </AccordionContent>
          </AccordionItem>
        ))}
      </ReferenceSection>

      <Section id="privacy" title={t('web.extensionPage.privacyTitle')}>
        <div className="flex max-w-prose flex-col gap-4">
          <p className="text-prose text-body">{t('web.extensionPage.privacyRecording')}</p>
          <p className="text-prose text-body">{t('web.extensionPage.privacySignIn')}</p>
          <p>
            <Link href="/#privacy" className={EXTENSION_LINK_CLASS}>
              {t('web.landing.localTitle')}
            </Link>
          </p>
        </div>
      </Section>
    </>
  );
}
