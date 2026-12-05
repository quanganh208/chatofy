import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DEFAULT_READING_APPEARANCE,
  READABLE_CONTRAST,
  drawnScheme,
  groundScheme,
  inkColor,
  inkContrast,
  parseReadingAppearance,
} from './reading-appearance.ts';

describe('parseReadingAppearance', () => {
  it('keeps every readable field and drops only the unreadable one', () => {
    const parsed = parseReadingAppearance(
      { targetColor: '#ABCDEF', font: 'comic', backgroundOpacity: 47, showTime: false },
      DEFAULT_READING_APPEARANCE,
    );
    assert.equal(parsed.targetColor, '#abcdef');
    assert.equal(parsed.font, DEFAULT_READING_APPEARANCE.font);
    assert.equal(parsed.backgroundOpacity, 45);
    assert.equal(parsed.showTime, false);
  });

  it('reads nothing as the defaults', () => {
    assert.deepEqual(
      parseReadingAppearance(null, DEFAULT_READING_APPEARANCE),
      DEFAULT_READING_APPEARANCE,
    );
  });
});

describe('grounds and schemes', () => {
  it('forces a scheme only for a one-colour ground drawn mostly opaque', () => {
    assert.equal(groundScheme('black'), 'dark');
    assert.equal(groundScheme('white'), 'light');
    assert.equal(groundScheme('black', 55), null);
    assert.equal(groundScheme('cream'), null);
    assert.equal(groundScheme('default'), null);
  });

  it('draws the default ink with the token unless the ground forces a scheme', () => {
    assert.equal(inkColor(DEFAULT_READING_APPEARANCE, 'targetColor', 'light'), null);
    const black = { ...DEFAULT_READING_APPEARANCE, background: 'black' as const };
    assert.equal(drawnScheme(black, 'light'), 'dark');
    assert.notEqual(inkColor(black, 'targetColor', 'light'), null);
  });
});

describe('inkContrast', () => {
  it('passes the default inks on the page', () => {
    assert.ok(
      inkContrast(DEFAULT_READING_APPEARANCE, 'targetColor', 'light').ratio >= READABLE_CONTRAST,
    );
  });

  it('measures a custom ink in both schemes, since a hex applies in both', () => {
    const nearBlack = { ...DEFAULT_READING_APPEARANCE, targetColor: '#111111' as const };
    const result = inkContrast(nearBlack, 'targetColor', 'light');
    assert.ok(result.ratio >= READABLE_CONTRAST);
    assert.equal(result.failsInOtherScheme, true);
  });
});
