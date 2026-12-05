import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { CreditBalance, Plan } from '@chatofy/types';
import {
  canBuyOn,
  offerAccessibilityLabel,
  topupPacks,
  topupRails,
  upgradeOptions,
} from './billing-offers.ts';

const plan = (overrides: Partial<Plan>): Plan => ({
  code: 'x',
  kind: 'topup',
  credits: 100,
  priceUsdCents: 500,
  priceVnd: 120_000,
  periodDays: null,
  rails: ['polar', 'sepay'],
  ...overrides,
});

const PLANS: Plan[] = [
  plan({ code: 'free', kind: 'free', priceUsdCents: null, priceVnd: null, rails: [] }),
  plan({ code: 'pro-card', kind: 'subscription', rails: ['polar'], priceVnd: null }),
  plan({ code: 'pro-pass', kind: 'pass', rails: ['sepay'], priceUsdCents: null }),
  plan({ code: 'big', credits: 500 }),
  plan({ code: 'small', credits: 100, rails: ['sepay'], priceUsdCents: null }),
];

const balance = (overrides: Partial<CreditBalance> = {}): CreditBalance => ({
  totalCredits: 10,
  planCredits: 10,
  topupCredits: 0,
  planResetsAt: null,
  plan: 'free',
  proSource: null,
  checkoutAllowed: true,
  rails: { polar: 'live', sepay: 'live' },
  ...overrides,
});

describe('billing offers', () => {
  it('needs the rail listed, not unavailable, and a price in its currency', () => {
    const p = plan({ rails: ['polar'] });
    assert.equal(canBuyOn(p, 'polar', balance()), true);
    assert.equal(canBuyOn(p, 'sepay', balance()), false);
    assert.equal(
      canBuyOn(p, 'polar', balance({ rails: { polar: 'unavailable', sepay: 'live' } })),
      false,
    );
    assert.equal(canBuyOn(plan({ priceUsdCents: null }), 'polar', balance()), false);
  });

  it('offers Free both upgrades, the first one filled', () => {
    const options = upgradeOptions(balance(), PLANS);
    assert.deepEqual(
      options.map((o) => [o.label, o.primary]),
      [
        ['web.billing.upgradeCard', true],
        ['web.billing.upgradeQr', false],
      ],
    );
  });

  it('fills nothing while checkout is closed', () => {
    assert.ok(upgradeOptions(balance({ checkoutAllowed: false }), PLANS).every((o) => !o.primary));
  });

  it('lets Pro by VietQR renew by VietQR, unfilled, and offers Pro by card nothing', () => {
    const qr = upgradeOptions(balance({ plan: 'pro', proSource: 'sepay' }), PLANS);
    assert.deepEqual(
      qr.map((o) => [o.label, o.primary]),
      [['web.billing.renewQr', false]],
    );
    assert.deepEqual(upgradeOptions(balance({ plan: 'pro', proSource: 'polar' }), PLANS), []);
  });

  it('lists top-up packs per rail, smallest first', () => {
    assert.deepEqual(topupRails(balance(), PLANS), ['polar', 'sepay']);
    assert.deepEqual(
      topupPacks(balance(), PLANS, 'sepay').map((p) => p.code),
      ['small', 'big'],
    );
    assert.deepEqual(
      topupPacks(balance(), PLANS, 'polar').map((p) => p.code),
      ['big'],
    );
  });

  it("names the price after the visible words, in the rail's currency", () => {
    const card = PLANS.find((p) => p.code === 'pro-card')!;
    const pass = PLANS.find((p) => p.code === 'pro-pass')!;
    assert.equal(
      offerAccessibilityLabel('Upgrade by card', card, 'polar', 'en'),
      'Upgrade by card $5.00',
    );
    assert.match(offerAccessibilityLabel('Gia hạn', pass, 'sepay', 'vi'), /^Gia hạn 120\.000\s₫$/);
  });
});
