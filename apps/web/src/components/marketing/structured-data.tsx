import { htmlLang } from '@chatofy/i18n';
import { LANGUAGE_CODES, type Plan } from '@chatofy/types';
import { serverEnv } from '@/config/server-env';
import { getLocale, getT } from '@/i18n/server';
import type { ExtensionRelease } from '@/lib/extension-release';
import { landingFaq } from '@/lib/landing-faq';
import { pricingOffers } from '@/lib/pricing-content';

/**
 * JSON-LD for a public page: the site, and the application it describes.
 *
 * Every value is something the page already says — the same dictionary strings as
 * the title and hero — because markup that disagrees with visible content is worse
 * than none. Deliberately absent: `aggregateRating` (there are no ratings, and
 * inventing them is the dark pattern the copy avoids) and HowTo markup.
 *
 * `FAQPage` appears only when `faq` is set, and only `/` sets it: that is the page that
 * renders the questions. It is built from `landingFaq`, the same list the FAQ section
 * renders, so the markup cannot answer a question the page does not. Search engines no
 * longer show it as a rich result for most sites; it is here for the answer engines
 * that read the markup, and it costs nothing because it cannot drift.
 *
 * `offers` appear only when `plans` is passed, and only `/pricing` passes it: that is
 * the one page that shows a price, so it is the one page whose markup may carry one.
 * The landing page passes nothing and its output is unchanged — no `offers` — which
 * `structured-data.spec.tsx` asserts. A `/pricing` whose plans failed to load passes
 * `null` and gets no offers either, matching a page that shows no prices.
 *
 * The browser extension's own `SoftwareApplication` appears only when `extension` is
 * passed, and only `/extension` passes it. Its version and download address are set only
 * when a release exists — the same release the page shows — so the markup never offers a
 * download the page does not.
 *
 * `inLanguage` reads the language registry, so adding a language updates it.
 */
export async function StructuredData({
  plans,
  faq = false,
  extension,
}: {
  plans?: Plan[] | null;
  faq?: boolean;
  extension?: { release: ExtensionRelease | null };
} = {}) {
  const t = await getT();
  const locale = await getLocale();
  const offers = plans?.length ? pricingOffers(t, locale, plans) : null;
  const url = new URL('/', serverEnv.WEB_BASE_URL).toString();

  const graph = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': `${url}#website`,
        name: 'Chatofy',
        url,
        inLanguage: [...LANGUAGE_CODES],
      },
      {
        '@type': 'SoftwareApplication',
        name: 'Chatofy',
        url,
        description: t('web.meta.homeDescription'),
        applicationCategory: 'CommunicationApplication',
        operatingSystem: 'Web',
        inLanguage: [...LANGUAGE_CODES],
        isPartOf: { '@id': `${url}#website` },
        ...(offers ? { offers } : {}),
      },
      ...(extension
        ? [
            {
              '@type': 'SoftwareApplication',
              '@id': new URL('/extension#extension', serverEnv.WEB_BASE_URL).toString(),
              name: t('extension.manifest.name'),
              url: new URL('/extension', serverEnv.WEB_BASE_URL).toString(),
              description: t('web.meta.extensionDescription'),
              applicationCategory: 'BrowserApplication',
              operatingSystem: 'Chrome, Edge, Brave',
              inLanguage: [...LANGUAGE_CODES],
              isPartOf: { '@id': `${url}#website` },
              ...(extension.release
                ? {
                    softwareVersion: extension.release.version,
                    datePublished: extension.release.publishedAt,
                    downloadUrl: new URL('/extension/download', serverEnv.WEB_BASE_URL).toString(),
                    releaseNotes: extension.release.releaseUrl,
                  }
                : {}),
            },
          ]
        : []),
      ...(faq
        ? [
            {
              '@type': 'FAQPage',
              '@id': `${url}#faq`,
              url: `${url}#faq`,
              inLanguage: htmlLang(locale),
              isPartOf: { '@id': `${url}#website` },
              mainEntity: landingFaq(t).map((entry) => ({
                '@type': 'Question',
                name: entry.question,
                acceptedAnswer: { '@type': 'Answer', text: entry.answer },
              })),
            },
          ]
        : []),
    ],
  };

  return (
    <script
      type="application/ld+json"
      // `<` escaped so a dictionary string can never close the script element.
      dangerouslySetInnerHTML={{ __html: JSON.stringify(graph).replace(/</g, '\\u003c') }}
    />
  );
}
