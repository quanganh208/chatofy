import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { TranslationContext } from '@chatofy/types';
import { allContexts, resolveContext, toHints } from './context-hints.ts';

function context(id: string, overrides: Partial<TranslationContext> = {}): TranslationContext {
  return {
    id,
    name: id,
    topic: null,
    hotwords: [],
    glossary: [],
    style: null,
    glossaryId: null,
    updatedAt: '2026-11-29T00:00:00Z',
    linkedGlossaryId: null,
    linkedGlossaryName: null,
    ...overrides,
  };
}

describe('AI Context hints', () => {
  it('lists own contexts before each team’s', () => {
    const list = allContexts({
      personal: [context('a')],
      teams: [{ teamId: 't', name: 'Team', contexts: [context('b')] }],
    });
    assert.deepEqual(
      list.map((c) => c.id),
      ['a', 'b'],
    );
  });

  it('resolves a missing id to no context', () => {
    assert.equal(resolveContext([context('a')], 'gone'), null);
    assert.equal(resolveContext([context('a')], null), null);
  });

  it('sends only the fields a context fills', () => {
    assert.deepEqual(
      toHints(context('a', { topic: 'Clinic', hotwords: ['MRI'], style: 'formal' })),
      { topic: 'Clinic', hotwords: ['MRI'], style: 'formal' },
    );
    assert.equal(toHints(context('a')), undefined);
    assert.equal(toHints(null), undefined);
  });
});
