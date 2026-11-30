import { describe, expect, it } from 'vitest';
import { formatDateWithMonth } from './date-format';

// Local noon, so the calendar day is the same in every time zone.
const date = new Date(2026, 10, 29, 12);

describe('formatDateWithMonth', () => {
  it('writes day and month', () => {
    expect(formatDateWithMonth('vi', date, { day: 'numeric' })).toBe('29 tháng 11');
    expect(formatDateWithMonth('en', date, { day: 'numeric' })).toBe('Nov 29');
    expect(formatDateWithMonth('zh', date, { day: 'numeric' })).toBe('11月29日');
  });

  it('writes the year when asked', () => {
    const parts = { year: 'numeric', day: 'numeric' } as const;
    expect(formatDateWithMonth('vi', date, parts)).toBe('29 tháng 11, 2026');
    expect(formatDateWithMonth('en', date, parts)).toBe('Nov 29, 2026');
    expect(formatDateWithMonth('zh', date, parts)).toBe('2026年11月29日');
  });

  it('writes the weekday when asked', () => {
    const parts = { weekday: 'long', day: 'numeric' } as const;
    expect(formatDateWithMonth('vi', date, parts)).toBe('Chủ Nhật, 29 tháng 11');
    expect(formatDateWithMonth('en', date, parts)).toBe('Sunday, Nov 29');
    expect(formatDateWithMonth('zh', date, parts)).toBe('11月29日星期日');
  });

  it('never abbreviates the Vietnamese month', () => {
    expect(formatDateWithMonth('vi', date, { day: 'numeric' })).not.toContain('thg');
  });
});
