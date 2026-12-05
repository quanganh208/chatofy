import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createTranslator, en } from '@chatofy/i18n';
import type { MinutesContent } from '@chatofy/types';
import { minutesMarkdown } from './minutes-markdown.ts';

const t = createTranslator(en);

const base: MinutesContent = {
  status: 'ready',
  summary: 'We met.',
  keyPoints: [],
  decisions: ['Ship it'],
  actionItems: [],
  generatedAt: null,
  model: null,
};

describe('minutesMarkdown', () => {
  it('copies standalone under the minutes title, leaving out empty groups', () => {
    assert.equal(
      minutesMarkdown(base, t),
      [
        `# ${t('common.minutes.title')}`,
        '',
        'We met.',
        '',
        `## ${t('common.minutes.decisions')}`,
        '- Ship it',
        '',
        `## ${t('common.minutes.actionItems')}`,
        t('common.minutes.noActionItems'),
      ].join('\n'),
    );
  });

  it('nests a level down with a summary heading, and names owner and due date', () => {
    const text = minutesMarkdown(
      {
        ...base,
        actionItems: [{ id: 'a', description: 'Book it', owner: 'Lan', dueDate: '2026-12-01' }],
      },
      t,
      { depth: 2, title: 'Minutes' },
    );
    assert.ok(text.startsWith(`## Minutes\n\n### ${t('common.minutes.summary')}\nWe met.`));
    assert.ok(
      text.endsWith(
        `- Book it (${t('common.minutes.owner')}: Lan, ${t('common.minutes.due')}: 2026-12-01)`,
      ),
    );
  });
});
