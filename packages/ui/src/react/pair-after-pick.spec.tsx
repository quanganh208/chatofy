import { describe, expect, it } from 'vitest';
import { LANGUAGE_CODES, allLanguagePairs } from '@chatofy/types';
import { pairAfterPick } from './language-select.js';

describe('pairAfterPick', () => {
  // Every pair, every side, every language: the one rule both surfaces share.
  for (const pair of allLanguagePairs(LANGUAGE_CODES)) {
    for (const side of ['source', 'target'] as const) {
      for (const code of LANGUAGE_CODES) {
        it(`${pair.source}→${pair.target}, ${side} := ${code}`, () => {
          const { source, target } = pairAfterPick(pair, side, code);
          expect(source).not.toBe(target);
          expect(side === 'source' ? source : target).toBe(code);
        });
      }
    }
  }

  it('keeps the other side when it can, and swaps only on a collision', () => {
    expect(pairAfterPick({ source: 'vi', target: 'en' }, 'target', 'zh')).toEqual({
      source: 'vi',
      target: 'zh',
    });
    expect(pairAfterPick({ source: 'vi', target: 'en' }, 'source', 'zh')).toEqual({
      source: 'zh',
      target: 'en',
    });
    expect(pairAfterPick({ source: 'vi', target: 'en' }, 'source', 'en')).toEqual({
      source: 'en',
      target: 'vi',
    });
    expect(pairAfterPick({ source: 'vi', target: 'en' }, 'target', 'vi')).toEqual({
      source: 'en',
      target: 'vi',
    });
    expect(pairAfterPick({ source: 'vi', target: 'en' }, 'source', 'vi')).toEqual({
      source: 'vi',
      target: 'en',
    });
  });

  it('picking detect keeps the target, and a detect pair never collides into a reverse', () => {
    expect(pairAfterPick({ source: 'vi', target: 'en' }, 'source', 'detect')).toEqual({
      source: 'detect',
      target: 'en',
    });
    expect(pairAfterPick({ source: 'detect', target: 'en' }, 'target', 'zh')).toEqual({
      source: 'detect',
      target: 'zh',
    });
    expect(pairAfterPick({ source: 'detect', target: 'en' }, 'source', 'vi')).toEqual({
      source: 'vi',
      target: 'en',
    });
    // "Detect" has no reverse, so the picked language stays where it was picked
    // and the translation moves to the first other registry language.
    expect(pairAfterPick({ source: 'detect', target: 'en' }, 'source', 'en')).toEqual({
      source: 'en',
      target: 'vi',
    });
    expect(pairAfterPick({ source: 'detect', target: 'vi' }, 'source', 'vi')).toEqual({
      source: 'vi',
      target: 'en',
    });
  });
});
