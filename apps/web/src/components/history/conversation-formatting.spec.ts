import { describe, expect, it } from 'vitest';
import type { ConversationSummary } from '@chatofy/types';
import { createTranslator, en } from '@chatofy/i18n';
import {
  activeDurationMs,
  durationMinutes,
  formatTime,
  formatTimeRange,
  groupByDay,
} from './conversation-formatting';

/**
 * The rounding the history row prints, pinned because the docblock above it was
 * describing a different function.
 *
 * It said "rounded up" while the code rounds to nearest, and the two agree on the
 * only example the comment gave — a 40-second conversation, which the floor
 * rescues either way. They disagree everywhere else, so nothing was catching it.
 */

const conversation = (startedAt: string, endedAt: string, pausedMs = 0): ConversationSummary => ({
  conversationId: '11111111-1111-4111-8111-111111111111',
  languages: ['vi', 'en'],
  startedAt,
  endedAt,
  turnCount: 1,
  preview: 'xin chào',
  hasMinutes: false,
  pausedMs,
  title: null,
  kind: 'one-way',
  hasRecording: false,
  speakerCount: 0,
  speakers: [],
});

describe('durationMinutes', () => {
  it('rounds to the nearest whole minute', () => {
    // 6m10s. Rounded UP this would read "7 min" — a length overstated by more
    // than a tenth of itself.
    expect(
      durationMinutes(conversation('2026-09-03T10:00:00.000Z', '2026-09-03T10:06:10.000Z')),
    ).toBe(6);
    expect(
      durationMinutes(conversation('2026-09-03T10:00:00.000Z', '2026-09-03T10:06:50.000Z')),
    ).toBe(7);
  });

  it('never reads "0 min", however short the conversation was', () => {
    // The floor, not the rounding, is what does this.
    expect(
      durationMinutes(conversation('2026-09-03T10:00:00.000Z', '2026-09-03T10:00:40.000Z')),
    ).toBe(1);
    expect(
      durationMinutes(conversation('2026-09-03T10:00:00.000Z', '2026-09-03T10:00:01.000Z')),
    ).toBe(1);
  });
});

describe('activeDurationMs', () => {
  it('leaves the paused time out, which is what the live clock counted', () => {
    // Ten minutes start to end, four of them paused.
    const paused = conversation('2026-09-03T10:00:00.000Z', '2026-09-03T10:10:00.000Z', 240_000);
    expect(activeDurationMs(paused)).toBe(360_000);
    expect(durationMinutes(paused)).toBe(6);
  });

  it('reads a conversation saved before pausing stopped the clock as its whole span', () => {
    expect(
      activeDurationMs(conversation('2026-09-03T10:00:00.000Z', '2026-09-03T10:10:00.000Z')),
    ).toBe(600_000);
  });

  it('never reads a negative length', () => {
    expect(
      activeDurationMs(
        conversation('2026-09-03T10:00:00.000Z', '2026-09-03T10:01:00.000Z', 120_000),
      ),
    ).toBe(0);
  });
});

describe('formatTimeRange', () => {
  it("joins the start and end times in the reader's locale", () => {
    const conversation = {
      startedAt: '2026-11-04T02:12:00.000Z',
      endedAt: '2026-11-04T02:40:00.000Z',
    };
    expect(formatTimeRange(conversation, 'en', createTranslator(en))).toBe(
      `${formatTime(conversation.startedAt, 'en')}–${formatTime(conversation.endedAt, 'en')}`,
    );
  });
});

describe('groupByDay heading', () => {
  // A day far enough back to be neither "Today" nor "Yesterday".
  const old = conversation(
    new Date(2020, 2, 5, 12).toISOString(),
    new Date(2020, 2, 5, 12, 5).toISOString(),
  );

  it('spells the month out in Vietnamese', () => {
    expect(groupByDay([old], 'vi')[0]?.label).toBe('Thứ Năm, 5 tháng 3');
  });

  it('keeps the short month in English', () => {
    expect(groupByDay([old], 'en')[0]?.label).toBe('Thursday, Mar 5');
  });
});
