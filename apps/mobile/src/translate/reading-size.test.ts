import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { nextReadingSize, parseReadingSize, READING_CLASSES } from './reading-size.ts';

describe('reading size', () => {
  it('cycles regular → large → largest → regular', () => {
    assert.equal(nextReadingSize('regular'), 'large');
    assert.equal(nextReadingSize('large'), 'largest');
    assert.equal(nextReadingSize('largest'), 'regular');
  });

  it('reads anything unknown as regular', () => {
    assert.equal(parseReadingSize('huge'), 'regular');
    assert.equal(parseReadingSize(null), 'regular');
    assert.equal(parseReadingSize('large'), 'large');
  });

  it('keeps the translation larger than the source at every step', () => {
    const order = ['text-base', 'text-md', 'text-lg', 'text-xl'];
    for (const { translation, source } of Object.values(READING_CLASSES)) {
      const step = (classes: string) => order.findIndex((c) => classes.split(' ').includes(c));
      assert.ok(step(translation) > step(source), `${translation} vs ${source}`);
    }
  });
});
