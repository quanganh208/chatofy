import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DEFAULT_READING_APPEARANCE } from './reading-appearance.ts';
import { readingStyle } from './reading-style.ts';

describe('readingStyle', () => {
  it('draws the page as it always was at step 3', () => {
    const style = readingStyle(DEFAULT_READING_APPEARANCE, 3, 'light');
    assert.equal(style.target.fontSize, 17);
    assert.equal(style.source.fontSize, 14);
    assert.equal(style.target.color, undefined);
    assert.equal(style.ground, null);
    assert.equal(style.scheme, 'light');
    assert.equal(style.textAlign, 'left');
  });

  it('scales, never tighter than the glyphs, and keeps the translation larger', () => {
    const compact = { ...DEFAULT_READING_APPEARANCE, lineHeight: 'compact' as const };
    const style = readingStyle(compact, 10, 'light');
    assert.equal(style.target.fontSize, 34);
    assert.ok(style.target.lineHeight > style.target.fontSize);
    assert.ok(style.target.fontSize > style.source.fontSize);
  });

  it('paints a forced ground at its opacity and draws its scheme', () => {
    const black = {
      ...DEFAULT_READING_APPEARANCE,
      background: 'black' as const,
      backgroundOpacity: 80,
    };
    const style = readingStyle(black, 3, 'light');
    assert.equal(style.scheme, 'dark');
    assert.equal(style.ground, '#000000cc');
    assert.ok(style.target.color);
  });
});
