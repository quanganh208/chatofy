import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Translate } from '@chatofy/i18n';
import { transcriptText } from './transcript-text.ts';

const t = ((key: string) => (key === 'web.history.speakerA' ? 'Speaker A' : key)) as Translate;

describe('transcriptText', () => {
  it('writes the title, then each turn with its translation behind an arrow', () => {
    const text = transcriptText(
      'Lunch',
      [
        {
          position: 0,
          sourceLanguage: 'vi',
          mixed: false,
          sourceText: 'Xin chào',
          translationLanguage: 'en',
          translation: 'Hello\nthere',
          speakerLabel: 'Lan',
        },
        {
          position: 1,
          sourceLanguage: 'en',
          mixed: false,
          sourceText: 'Hi',
          translationLanguage: 'vi',
          translation: '',
          speakerLabel: null,
        },
      ],
      t,
    );
    assert.equal(
      text,
      ['Lunch', '', 'Lan', 'Xin chào', '→ Hello', '→ there', '', 'Speaker A', 'Hi', ''].join('\n'),
    );
  });
});
