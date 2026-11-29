import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Translate } from '@chatofy/i18n';
import type { MinutesContent } from '@chatofy/types';
import { minutesText } from './minutes-text.ts';

const WORDS: Record<string, string> = {
  'common.minutes.summary': 'Summary',
  'common.minutes.keyPoints': 'Key points',
  'common.minutes.decisions': 'Decisions',
  'common.minutes.actionItems': 'Action items',
  'common.minutes.noActionItems': 'No action items.',
  'common.minutes.owner': 'Owner',
  'common.minutes.due': 'Due',
};
const t = ((key: string) => WORDS[key] ?? key) as Translate;

const base: MinutesContent = {
  status: 'ready',
  summary: 'We met.',
  keyPoints: [],
  decisions: ['Ship it'],
  actionItems: [],
  generatedAt: null,
  model: null,
};

describe('minutesText', () => {
  it('writes each group under its heading and leaves out empty ones', () => {
    assert.equal(
      minutesText('Standup', base, t),
      'Standup\n\nSummary\nWe met.\n\nDecisions\n• Ship it\n\nAction items\nNo action items.\n',
    );
  });

  it('lists action items with owner and due date when known', () => {
    const text = minutesText(
      'Standup',
      { ...base, actionItems: [{ id: 'a', description: 'Write', owner: 'Lan', dueDate: null }] },
      t,
    );
    assert.match(text, /Action items\n• Write\n {2}Owner: Lan\n$/);
  });
});
