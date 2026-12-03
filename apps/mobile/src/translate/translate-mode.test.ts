import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  asksTwoWay,
  isValidPair,
  normalizePair,
  pairForMode,
  sourceChoices,
  targetChoices,
  storedLanguages,
  swapPair,
  withSource,
  withTarget,
} from './translate-mode.ts';

describe('asksTwoWay', () => {
  it('asks for two-way on a named vi↔en pair in two-way mode, either way round', () => {
    assert.equal(asksTwoWay({ source: 'vi', target: 'en' }, 'two-way'), true);
    assert.equal(asksTwoWay({ source: 'en', target: 'vi' }, 'two-way'), true);
  });

  it('declares the source in one-way mode, even on a pair two-way could run', () => {
    assert.equal(asksTwoWay({ source: 'vi', target: 'en' }, 'one-way'), false);
  });

  it('stays one-way for Auto-detect and for pairs with Chinese', () => {
    assert.equal(asksTwoWay({ source: 'detect', target: 'en' }, 'two-way'), false);
    assert.equal(asksTwoWay({ source: 'vi', target: 'zh' }, 'two-way'), false);
    assert.equal(asksTwoWay({ source: 'zh', target: 'en' }, 'two-way'), false);
  });
});

describe('two-way choices', () => {
  it('offers only sources two-way can run with, and never Auto-detect', () => {
    assert.deepEqual(sourceChoices('en', 'two-way'), ['vi']);
    assert.deepEqual(sourceChoices('zh', 'two-way'), []);
  });

  it('offers only targets some source runs with', () => {
    assert.deepEqual(targetChoices('two-way'), ['vi', 'en']);
    assert.deepEqual(targetChoices('one-way'), ['vi', 'en', 'zh']);
  });
});

describe('pairForMode', () => {
  it('keeps a pair two-way can run, and any valid pair in one-way', () => {
    assert.deepEqual(pairForMode({ source: 'en', target: 'vi' }, 'two-way'), {
      source: 'en',
      target: 'vi',
    });
    assert.deepEqual(pairForMode({ source: 'detect', target: 'en' }, 'one-way'), {
      source: 'detect',
      target: 'en',
    });
  });

  it('keeps the output language when switching to two-way where it can', () => {
    assert.deepEqual(pairForMode({ source: 'detect', target: 'en' }, 'two-way'), {
      source: 'vi',
      target: 'en',
    });
    assert.deepEqual(pairForMode({ source: 'zh', target: 'vi' }, 'two-way'), {
      source: 'en',
      target: 'vi',
    });
  });

  it('falls back to a pair that runs when the output language cannot', () => {
    assert.deepEqual(pairForMode({ source: 'vi', target: 'zh' }, 'two-way'), {
      source: 'en',
      target: 'vi',
    });
  });
});

describe('sourceChoices', () => {
  it('offers Auto-detect only where the target can be identified against', () => {
    assert.deepEqual(sourceChoices('en'), ['vi', 'zh', 'detect']);
    assert.deepEqual(sourceChoices('vi'), ['en', 'zh', 'detect']);
    // Chinese output: turns are identified as vi or en and translated into zh.
    assert.ok(sourceChoices('zh').includes('detect'));
  });

  it('never offers the target as a source', () => {
    for (const target of ['vi', 'en', 'zh'] as const) {
      assert.ok(!sourceChoices(target).includes(target));
    }
  });
});

describe('picking', () => {
  it('keeps the target when a source is picked', () => {
    assert.deepEqual(withSource({ source: 'vi', target: 'en' }, 'detect'), {
      source: 'detect',
      target: 'en',
    });
  });

  it('swaps when the target picked is the current source', () => {
    assert.deepEqual(withTarget({ source: 'vi', target: 'en' }, 'vi'), {
      source: 'en',
      target: 'vi',
    });
  });

  it('repairs an Auto-detect source that the new target cannot hold, and never yields a same-language pair', () => {
    for (const source of ['vi', 'en', 'zh', 'detect'] as const) {
      for (const target of ['vi', 'en', 'zh'] as const) {
        const next = withTarget(
          { source: source === target ? 'vi' : source, target: 'en' },
          target,
        );
        assert.ok(isValidPair(next), JSON.stringify(next));
      }
    }
  });
});

describe('swapPair', () => {
  it('exchanges the sides of a named pair and refuses Auto-detect', () => {
    assert.deepEqual(swapPair({ source: 'vi', target: 'en' }), { source: 'en', target: 'vi' });
    assert.equal(swapPair({ source: 'detect', target: 'en' }), null);
  });
});

describe('normalizePair', () => {
  it('repairs a stored pair that names one language twice', () => {
    const fixed = normalizePair({ source: 'en', target: 'en' });
    assert.ok(isValidPair(fixed));
    assert.equal(fixed.target, 'en');
  });
});

describe('storedLanguages', () => {
  it('stores a named pair source first, and an auto-detected one with the whole registry', () => {
    assert.deepEqual(storedLanguages({ source: 'vi', target: 'en' }), ['vi', 'en']);
    const detected = storedLanguages({ source: 'detect', target: 'en' });
    assert.equal(detected[0], 'en');
    assert.ok(detected.length > 2);
  });
});
