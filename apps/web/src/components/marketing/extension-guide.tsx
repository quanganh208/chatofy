import Image from 'next/image';
import Link from 'next/link';
import type { Locale } from '@chatofy/i18n';
import { getLocale, getT } from '@/i18n/server';
import { popupLabels as popupLabelsOf } from '@/lib/extension-page-content';
import { cn } from '@/lib/utils';
import { EXTENSION_LINK_CLASS } from './extension-hero';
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
 * Real screenshots, captured from the built extension loaded into Chromium with the
 * browser's interface language set to each locale, so Chrome's own buttons read as the
 * steps name them. Not mockups: the page tells someone where to click in a UI we do not
 * draw, and a drawing of Chrome would be wrong the day Chrome moves a button.
 * Dimensions are the files' own (captured at 2x).
 */
const SHOTS = {
  // Beside the steps from `lg`, the full column below it.
  extensions: {
    file: 'chrome-extensions',
    width: 1680,
    height: 800,
    sizes: '(min-width: 1024px) 50vw, 100vw',
  },
  // Never wider than the real popup.
  popup: { file: 'popup-sign-in', width: 680, height: 720, sizes: '20rem' },
} as const;

function shotSrc(shot: keyof typeof SHOTS, locale: Locale): string {
  return `/extension-guide/${SHOTS[shot].file}-${locale}.png`;
}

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

/** A screenshot on the page ground: a hairline frame, no shadow, never a control. */
function Shot({
  shot,
  locale,
  alt,
  className,
}: {
  shot: keyof typeof SHOTS;
  locale: Locale;
  alt: string;
  className?: string;
}) {
  const { width, height, sizes } = SHOTS[shot];
  return (
    <Image
      src={shotSrc(shot, locale)}
      alt={alt}
      width={width}
      height={height}
      sizes={sizes}
      className={cn('border-hairline h-auto w-full rounded-xl border', className)}
    />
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
 * Install, use and update: the three sequences, each beside the screenshot of the
 * screen it happens on. Install and update share the folder rule — unzip somewhere
 * kept, and update over the same place — because the folder IS the extension's
 * identity: a new path is a new extension, signed out.
 */
export async function ExtensionGuide() {
  const [t, locale] = await Promise.all([getT(), getLocale()]);
  const popupLabels = popupLabelsOf(t);

  return (
    <>
      <Section
        id="install"
        title={t('web.extensionPage.installTitle')}
        description={t('web.extensionPage.installBody')}
      >
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-16">
          <Steps
            steps={[
              t('web.extensionPage.installStepOne'),
              t('web.extensionPage.installStepTwo'),
              t('web.extensionPage.installStepThree'),
              t('web.extensionPage.installStepFour'),
              t('web.extensionPage.installStepFive'),
            ]}
          />
          <Shot
            shot="extensions"
            locale={locale}
            alt={t('web.extensionPage.installShotAlt')}
            className="lg:self-start"
          />
        </div>
      </Section>

      <Section id="use" title={t('web.extensionPage.useTitle')}>
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-16">
          <div className="flex flex-col gap-10">
            <Steps
              steps={[
                <>
                  <p>{t('web.extensionPage.useStepOne')}</p>
                  <p>
                    <Link href="/register" className={EXTENSION_LINK_CLASS}>
                      {t('web.extensionPage.useNoAccount')}
                    </Link>
                  </p>
                </>,
                t('web.extensionPage.useStepTwo'),
                t('web.extensionPage.useStepThree', popupLabels),
                t('web.extensionPage.useStepFour'),
              ]}
            />
            <p className="text-body text-foreground border-border max-w-prose border-l-2 pl-4">
              {t('web.extensionPage.useFacebook')}
            </p>
            <div className="flex max-w-prose flex-col gap-3">
              <h3 className="text-heading font-display tracking-tight">
                {t('web.extensionPage.useVoiceTitle')}
              </h3>
              <p className="text-prose text-body">
                {t('web.extensionPage.useVoiceBody', popupLabels)}
              </p>
            </div>
            <p className="text-prose text-body max-w-prose">
              {t('web.extensionPage.useCredits')}{' '}
              <Link href="/pricing" className={EXTENSION_LINK_CLASS}>
                {t('web.extensionPage.usePricing')}
              </Link>
            </p>
          </div>
          <Shot
            shot="popup"
            locale={locale}
            alt={t('web.extensionPage.useShotAlt')}
            className="max-w-80 lg:self-start"
          />
        </div>
      </Section>

      <Section id="update" title={t('web.extensionPage.updateTitle')}>
        <div className="flex flex-col gap-8">
          <Steps
            steps={[
              t('web.extensionPage.updateStepOne'),
              t('web.extensionPage.updateStepTwo'),
              t('web.extensionPage.updateStepThree'),
            ]}
          />
          <p className="text-body text-foreground border-border max-w-prose border-l-2 pl-4">
            {t('web.extensionPage.updateSameFolder')}
          </p>
        </div>
      </Section>
    </>
  );
}
