import type { Metadata } from 'next';
import { getT } from '@/i18n/server';
import { ExtensionGuide, ExtensionPageNav } from '@/components/marketing/extension-guide';
import { ExtensionHero } from '@/components/marketing/extension-hero';
import { ExtensionPermissions } from '@/components/marketing/extension-permissions';
import { SOCIAL_CARD } from '@/components/marketing/social-card';
import { StructuredData } from '@/components/marketing/structured-data';
import { lookupLatestExtensionRelease } from '@/lib/extension-release';

/**
 * Rendered per request, never prerendered. The version on the page is GitHub's newest
 * extension release, and a prerendered page would publish whatever the build machine
 * saw — before the first release, "nothing yet" — until the next deploy. GitHub itself
 * is asked at most once every ten minutes, through the fetch cache.
 */
export const dynamic = 'force-dynamic';

/** `/extension`'s title and description, from the dictionary, like `/pricing`'s. */
export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  const title = t('web.meta.extension');
  const description = t('web.meta.extensionDescription');
  return {
    title,
    description,
    alternates: {
      canonical: '/extension',
      types: { 'text/markdown': '/extension.md' },
    },
    // The image is named here, not left to the file convention — see `SOCIAL_CARD`.
    openGraph: {
      title,
      description,
      url: '/extension',
      siteName: 'Chatofy',
      type: 'website',
      images: [SOCIAL_CARD],
    },
    twitter: { card: 'summary_large_image', title, description, images: [SOCIAL_CARD] },
  };
}

/**
 * Where the browser extension is downloaded, and how to install, use and update it.
 *
 * The extension is a load-unpacked zip on GitHub Releases, not a store listing, so this
 * page carries what a store would: the current version, the one Download button, the
 * install steps, what each permission is for, and the fixes for the ways a manual
 * install goes wrong.
 *
 * The release is looked up once and handed to both the hero and the JSON-LD, so the
 * markup's version is the one on screen. Before the first release, or while GitHub
 * cannot be asked, the hero says so and draws no button; the guide below still reads
 * the same, because the steps do not depend on a version.
 *
 * One filled control on the page — the hero's Download — and none in the guide
 * (`accent-budget.spec.tsx`). Everything else is lists and hairlines on the page ground.
 */
export default async function ExtensionPage() {
  const lookup = await lookupLatestExtensionRelease();
  const release = lookup.status === 'found' ? lookup.release : null;
  return (
    <>
      <StructuredData extension={{ release }} />
      <ExtensionHero lookup={lookup} />
      <ExtensionPageNav />
      <ExtensionGuide />
      <ExtensionPermissions />
    </>
  );
}
