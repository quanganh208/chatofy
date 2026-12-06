import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { composite, contrastRatio, isHexColor, withOpacity } from './color-contrast.ts';

describe('color contrast', () => {
  it('accepts only six-digit hex colours', () => {
    assert.equal(isHexColor('#a1B2c3'), true);
    assert.equal(isHexColor('#abc'), false);
    assert.equal(isHexColor('a1b2c3'), false);
    assert.equal(isHexColor(42), false);
  });

  it('measures black on white at 21:1, either way round', () => {
    assert.equal(Math.round(contrastRatio('#000000', '#ffffff')), 21);
    assert.equal(contrastRatio('#ffffff', '#000000'), contrastRatio('#000000', '#ffffff'));
    assert.equal(contrastRatio('#777777', '#777777'), 1);
  });

  it('composites a ground over the page at its opacity', () => {
    assert.equal(composite('#000000', '#ffffff', 1), '#000000');
    assert.equal(composite('#000000', '#ffffff', 0), '#ffffff');
    assert.equal(composite('#000000', '#ffffff', 0.5), '#808080');
  });

  it('adds an alpha byte only below full opacity', () => {
    assert.equal(withOpacity('#112233', 100), '#112233');
    assert.equal(withOpacity('#112233', 50), '#11223380');
    assert.equal(withOpacity('#112233', 0), '#11223300');
  });
});
