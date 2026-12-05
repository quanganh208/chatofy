import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { searchTerm, titleOf } from './history-format.ts';

describe('searchTerm', () => {
  it('sends nothing until the term is long enough for the API', () => {
    assert.equal(searchTerm(' a '), '');
    assert.equal(searchTerm('  xin chào '), 'xin chào');
    assert.equal(searchTerm(''), '');
  });
});

describe('titleOf', () => {
  it('prefers the written title and falls back to the preview', () => {
    assert.equal(titleOf({ title: ' Họp nhóm ', preview: 'xin chào' }), 'Họp nhóm');
    assert.equal(titleOf({ title: null, preview: ' xin chào ' }), 'xin chào');
    assert.equal(titleOf({ title: null, preview: '   ' }), null);
  });
});
