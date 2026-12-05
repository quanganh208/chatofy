import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createTranslator, en } from '@chatofy/i18n';
import type { ConversationSummary } from '@chatofy/types';
import {
  durationMinutes,
  formatDateWithMonth,
  languagePairSpoken,
  languagePairText,
  speakerName,
  speakersLabel,
} from './conversation-formatting.ts';
import { describeConversation } from './describe-conversation.ts';

const t = createTranslator(en);

const base: ConversationSummary = {
  conversationId: 'c1',
  languages: ['vi', 'en'],
  startedAt: '2026-11-05T10:00:00.000Z',
  endedAt: '2026-11-05T10:10:00.000Z',
  turnCount: 8,
  preview: 'xin chào',
  hasMinutes: false,
  pausedMs: 0,
  title: null,
  kind: 'two-way',
  hasRecording: false,
  speakerCount: 0,
  speakers: [],
};

describe('durationMinutes', () => {
  it('leaves paused time out and never reads under a minute', () => {
    assert.equal(durationMinutes({ ...base, pausedMs: 4 * 60_000 }), 6);
    assert.equal(durationMinutes({ ...base, endedAt: '2026-11-05T10:00:10.000Z' }), 1);
    assert.equal(durationMinutes({ ...base, pausedMs: 10 * 60_000 }), 1);
    assert.equal(durationMinutes({ ...base, startedAt: 'x', endedAt: 'y' }), 1);
  });
});

describe('the meta line', () => {
  it('leads with the kind, then the pair, the length and the turns', () => {
    assert.equal(
      describeConversation(t, base),
      'Two-way · Vietnamese ⇆ English · 10 min · 8 turns',
    );
    assert.equal(
      describeConversation(t, { ...base, kind: 'one-way', turnCount: 1 }),
      'One-way · Vietnamese → English · 10 min · 1 turn',
    );
  });

  it('names an auto-detected conversation by its output only', () => {
    const detected: ConversationSummary = {
      ...base,
      kind: 'auto-detect',
      languages: ['en', 'vi', 'zh'],
    };
    assert.equal(languagePairText(detected, t), 'Auto-detect → English');
  });

  it('speaks the direction as a word', () => {
    assert.equal(languagePairSpoken(base, t), 'Vietnamese and English');
    assert.equal(languagePairSpoken({ ...base, kind: 'one-way' }, t), 'Vietnamese to English');
  });
});

describe('speakers', () => {
  it('counts, and names them when the reader did', () => {
    assert.equal(speakersLabel(t, { speakerCount: 2, speakers: [] }), '2 speakers');
    assert.equal(speakersLabel(t, { speakerCount: 1, speakers: ['Lan'] }), '1 speaker: Lan');
  });

  it('falls back to Speaker A or B by side', () => {
    assert.equal(speakerName({ speakerLabel: null, speakerRole: 'speaker_b' }, t), 'Speaker B');
    assert.equal(speakerName({ speakerLabel: 'An', speakerRole: 'speaker_b' }, t), 'An');
  });
});

describe('formatDateWithMonth', () => {
  it('spells the month out in Vietnamese only', () => {
    const date = new Date(2026, 10, 29);
    assert.match(formatDateWithMonth('vi', date, { day: 'numeric' }), /tháng 11/);
    assert.match(formatDateWithMonth('en', date, { day: 'numeric' }), /Nov/);
  });
});
