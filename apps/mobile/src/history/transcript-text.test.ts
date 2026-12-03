import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Translate } from '@chatofy/i18n';
import { transcriptText } from './transcript-text.ts';

const NAMES: Record<string, string> = {
  'web.history.speakerA': 'Speaker A',
  'web.history.speakerB': 'Speaker B',
};
const t = ((key: string) => NAMES[key] ?? key) as Translate;

describe('transcriptText', () => {
  it('writes the title, then each turn with its translation behind an arrow, naming an unlabelled speaker by side', () => {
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
          speakerRole: 'speaker_a',
        },
        {
          position: 1,
          sourceLanguage: 'en',
          mixed: false,
          sourceText: 'Hi',
          translationLanguage: 'vi',
          translation: '',
          speakerLabel: null,
          speakerRole: 'speaker_b',
        },
        {
          position: 2,
          sourceLanguage: 'vi',
          mixed: false,
          sourceText: 'Vâng',
          translationLanguage: 'en',
          translation: 'Yes',
          speakerLabel: null,
          speakerRole: 'speaker_a',
        },
      ],
      t,
    );
    assert.equal(
      text,
      [
        'Lunch',
        '',
        'Lan',
        'Xin chào',
        '→ Hello',
        '→ there',
        '',
        'Speaker B',
        'Hi',
        '',
        'Speaker A',
        'Vâng',
        '→ Yes',
        '',
      ].join('\n'),
    );
  });
});
