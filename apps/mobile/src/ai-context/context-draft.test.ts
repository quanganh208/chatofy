import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CONTEXT_LIMITS } from '@chatofy/types';
import {
  canSave,
  draftChanged,
  emptyDraft,
  keywordsOf,
  requestOf,
  tooManyKeywords,
} from './context-draft.ts';

describe('AI Context draft', () => {
  it('reads keywords one per line, trimmed, without blank lines', () => {
    assert.deepEqual(keywordsOf('  Chatofy \n\nPTIT\n  '), ['Chatofy', 'PTIT']);
  });

  it('needs a name and keywords within the limits to save', () => {
    const draft = emptyDraft('c1');
    assert.equal(canSave(draft), false);
    assert.equal(canSave({ ...draft, name: 'Clinic' }), true);
    assert.equal(canSave({ ...draft, name: 'x', hotwords: 'a'.repeat(65) }), false);
    const many = Array.from({ length: CONTEXT_LIMITS.MAX_HOTWORDS + 1 }, (_, i) => `k${i}`);
    assert.equal(tooManyKeywords(many.join('\n')), true);
  });

  it('sends a trimmed request with an empty topic as null', () => {
    assert.deepEqual(
      requestOf({
        ...emptyDraft('c1'),
        name: ' Clinic ',
        topic: '  ',
        hotwords: 'a\nb',
        style: 'formal',
      }),
      {
        name: 'Clinic',
        topic: null,
        hotwords: ['a', 'b'],
        glossary: [],
        style: 'formal',
        glossaryId: null,
      },
    );
  });

  it('counts any edited field as an unsaved change, and nothing else', () => {
    const draft = emptyDraft('c1');
    assert.equal(draftChanged(draft, { ...draft }), false);
    assert.equal(draftChanged(draft, { ...draft, topic: 'Clinic visits' }), true);
    assert.equal(draftChanged(draft, { ...draft, style: 'casual' }), true);
    assert.equal(draftChanged(draft, { ...draft, glossaryId: 'g1' }), true);
  });
});
