// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { accentFilledControls } from '@/design/accent-count';

/**
 * One filled control per section, mechanically.
 *
 * "One accent-filled control per screen" is a visual rule with no full mechanical check
 * — a page-level count would wrongly fail the legitimate hero-CTA-plus-footer-CTA pair,
 * which are a viewport apart and both correct. The SECTION is the unit that genuinely
 * owns at most one, and a marketing page is exactly where someone reaches for a filled
 * button in every band. That is the sprawl this catches.
 *
 * The composed page stays a review item; this covers the part that is checkable.
 *
 * The sections are awaited into elements rather than mounted as children. They are
 * async server components — resolving the locale awaits a cookie — and `await`ing one
 * outside a request is fine here because `getT` is mocked to the English dictionary.
 */

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// `getT` reads a cookie through `next/headers`, which only exists inside a request.
// The dictionary is the thing under test here, not the resolution, so it is handed
// over directly.
vi.mock('@/i18n/server', async () => {
  const { createTranslator, en } = await import('@chatofy/i18n');
  return {
    getT: () => Promise.resolve(createTranslator(en)),
    getLocale: () => Promise.resolve('en'),
  };
});

// SIGNED OUT, deliberately and narrowly. `FooterCta` reads the session to decide
// whether to ask a visitor to start translating, and the signed-out page is what
// these counts were written against — it is the page with the most filled controls
// on it, so it is the one worth holding a ceiling over. A mock that returned a
// session would quietly count a DIFFERENT page and still pass.
vi.mock('@/../auth', () => ({ auth: () => Promise.resolve(null) }));

// The pricing band's fetcher is server-only by design; this spec counts the band it
// renders, handed the plans directly.
vi.mock('server-only', () => ({}));

// The header's language switcher and theme toggle are client components that reach
// for the router and the session; neither decides anything this spec counts.
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('next-auth/react', () => ({ useSession: () => ({ status: 'unauthenticated' }) }));

const { MarketingHeader } = await import('@/components/layout/marketing-header');
const { LocaleProvider } = await import('@/i18n/provider');
const { Hero } = await import('./hero');
const { HowItWorks } = await import('./how-it-works');
const { Modes } = await import('./modes');
const { UseCases } = await import('./use-cases');
const { PricingTeaserBody } = await import('./pricing-teaser');
const { Faq } = await import('./faq');
const { MarketingFooter } = await import('@/components/layout/marketing-footer');
const { RecordingPrivacy } = await import('./recording-privacy');
const { Surfaces } = await import('./surfaces');
const { FooterCta } = await import('./footer-cta');
const { PricingHero, PricingPlans } = await import('./pricing-plans');
const { SEEDED_PLANS } = await import('@/lib/seeded-plans.fixture');
const { ExtensionHero } = await import('./extension-hero');
const { ExtensionGuide, ExtensionPageNav } = await import('./extension-guide');
const { ExtensionPermissions } = await import('./extension-permissions');

const EXTENSION_RELEASE = {
  version: '0.2.0',
  publishedAt: '2026-11-28T12:00:00Z',
  releaseUrl: 'https://github.com/quanganh208/chatofy/releases/tag/extension-v0.2.0',
  assetUrl:
    'https://github.com/quanganh208/chatofy/releases/download/extension-v0.2.0/chatofy-extension-0.2.0.zip',
  size: 1_234_567,
};

const SECTIONS = [
  // Zero, and it is the row that makes the hero's one mean something: the header
  // shares the first viewport with the hero, so a filled "Get started" up here is a
  // second filled control on the screen people see first.
  { name: 'MarketingHeader', render: MarketingHeader, filled: 0 },
  { name: 'Hero', render: Hero, filled: 1 },
  // The bento's one action is the outline "Create a meeting"; its mockups are pictures
  // and hold no controls at all.
  { name: 'Modes', render: Modes, filled: 0 },
  { name: 'HowItWorks', render: HowItWorks, filled: 0 },
  { name: 'UseCases', render: UseCases, filled: 0 },
  { name: 'RecordingPrivacy', render: RecordingPrivacy, filled: 0 },
  { name: 'Surfaces', render: Surfaces, filled: 0 },
  // No buy button, with an allowance or without: checkout is not open to the public.
  {
    name: 'PricingTeaser',
    render: () => PricingTeaserBody({ plans: SEEDED_PLANS }),
    filled: 0,
  },
  { name: 'PricingTeaser (no plans)', render: () => PricingTeaserBody({ plans: null }), filled: 0 },
  { name: 'Faq', render: Faq, filled: 0 },
  { name: 'FooterCta', render: FooterCta, filled: 1 },
  { name: 'MarketingFooter', render: MarketingFooter, filled: 0 },
  // `/pricing`. The hero's "Start free" is the page's one ask; the plan bands have no
  // buy button — checkout is not open to the public — with prices or without.
  { name: 'PricingHero', render: PricingHero, filled: 1 },
  { name: 'PricingPlans', render: () => PricingPlans({ plans: SEEDED_PLANS }), filled: 0 },
  { name: 'PricingPlans (no prices)', render: () => PricingPlans({ plans: null }), filled: 0 },
  // `/extension`. Download is the page's one ask, and it exists only when there is a
  // build to download: before the first release, or with GitHub unreachable, the hero
  // says so and draws nothing filled. The guide below spends no accent.
  {
    name: 'ExtensionHero',
    render: () => ExtensionHero({ lookup: { status: 'found', release: EXTENSION_RELEASE } }),
    filled: 1,
  },
  {
    name: 'ExtensionHero (no release yet)',
    render: () => ExtensionHero({ lookup: { status: 'none' } }),
    filled: 0,
  },
  {
    name: 'ExtensionHero (GitHub unreachable)',
    render: () => ExtensionHero({ lookup: { status: 'unavailable' } }),
    filled: 0,
  },
  { name: 'ExtensionPageNav', render: ExtensionPageNav, filled: 0 },
  { name: 'ExtensionGuide', render: ExtensionGuide, filled: 0 },
  { name: 'ExtensionPermissions', render: ExtensionPermissions, filled: 0 },
] as const;

let root: Root | undefined;
let container: HTMLElement;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
});

afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  container.remove();
});

describe('the public pages accent budget', () => {
  it.each(SECTIONS)('$name renders $filled filled controls', async ({ name, render, filled }) => {
    const element = await render();
    await act(async () => {
      root = createRoot(container);
      root.render(<LocaleProvider>{element}</LocaleProvider>);
      await Promise.resolve();
    });

    // The class, not the variant attribute: what makes a control read as THE action is
    // the accent fill, and a hand-written `bg-primary` on something that is not a
    // Button spends the same budget. The counting itself is shared with the
    // screen-level app spec — two gates for one rule must not drift into two
    // definitions of "accent-filled".
    const actual = accentFilledControls(container).length;
    expect(actual).toBe(filled);
    // The RULE, asserted separately from the number the row declares — the same
    // pairing the app gate carries, and for the same reason: a table alone goes
    // green when someone edits `filled` from 1 to 2, which is one token and no
    // other signal. One accent-filled control per section is the ceiling whatever
    // the row says.
    expect(actual, `${name} draws ${actual} accent-filled controls`).toBeLessThanOrEqual(1);
    expect(container.textContent?.length ?? 0, 'the section rendered nothing').toBeGreaterThan(20);
  });
});
