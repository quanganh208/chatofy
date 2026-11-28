import Link from 'next/link';
import { getT } from '@/i18n/server';
import {
  EXTENSION_PERMISSIONS,
  EXTENSION_TROUBLE,
  popupLabels as popupLabelsOf,
} from '@/lib/extension-page-content';
import { EXTENSION_LINK_CLASS } from './extension-hero';
import { Section } from './section';

/**
 * Permissions, troubleshooting and the privacy note: the half of `/extension` that is
 * read when something needs explaining rather than when installing.
 *
 * Both lists are `dl`s on the page ground — a term and what it means — not cards and not
 * an accordion: every answer stays visible, so find-in-page reaches it and a reader
 * scanning for their symptom does not have to open each row. No control here is filled.
 */
export async function ExtensionPermissions() {
  const t = await getT();
  const popupLabels = popupLabelsOf(t);

  return (
    <>
      <Section
        id="permissions"
        title={t('web.extensionPage.permissionsTitle')}
        description={t('web.extensionPage.permissionsBody')}
      >
        <dl className="border-hairline grid border-t md:grid-cols-2 md:gap-x-12">
          {EXTENSION_PERMISSIONS.map(({ name, topic }) => (
            <div key={topic} className="border-hairline flex flex-col gap-1 border-b py-5">
              <dt className="flex flex-wrap items-baseline gap-x-3">
                <span className="text-body text-foreground font-medium">
                  {t(`web.extensionPage.perm${topic}Label`)}
                </span>
                {name ? (
                  <code className="text-hint text-muted-foreground font-mono break-all">
                    {name}
                  </code>
                ) : null}
              </dt>
              <dd className="text-prose text-body max-w-prose break-words">
                {t(`web.extensionPage.perm${topic}`, popupLabels)}
              </dd>
            </div>
          ))}
        </dl>
        <p className="text-prose text-body mt-8 max-w-prose break-words">
          {t('web.extensionPage.permissionsOff', popupLabels)}
        </p>
      </Section>

      <Section id="troubleshooting" title={t('web.extensionPage.troubleTitle')}>
        <dl className="border-hairline flex flex-col border-t">
          {EXTENSION_TROUBLE.map((topic) => (
            <div
              key={topic}
              className="border-hairline grid gap-2 border-b py-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] lg:gap-16"
            >
              <dt className="text-body text-foreground font-medium">
                {t(`web.extensionPage.trouble${topic}Question`)}
              </dt>
              <dd className="text-prose text-body max-w-prose break-words">
                {t(`web.extensionPage.trouble${topic}Answer`, popupLabels)}
              </dd>
            </div>
          ))}
        </dl>
      </Section>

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
