import { describe, expect, it } from 'vitest';
import { createTranslator, en, vi } from '@chatofy/i18n';
import { formatCredits, formatDay, formatSignedCredits } from './credit-format';

describe('credit amounts', () => {
  const t = createTranslator(en);

  it('writes a debit with a true minus sign, not a hyphen', () => {
    expect(formatCredits(t, 'en', -12.5)).toBe('\u221212.5 credits');
    expect(formatSignedCredits(t, 'en', -12.5)).toBe('\u221212.5 credits');
    expect(formatSignedCredits(t, 'en', -1)).toBe('\u22121 credit');
  });

  it('signs an addition and leaves zero unsigned', () => {
    expect(formatSignedCredits(t, 'en', 120)).toBe('+120 credits');
    expect(formatSignedCredits(t, 'en', 0)).toBe('0 credits');
    expect(formatCredits(t, 'en', 1500)).toBe('1,500 credits');
  });

  it('keeps the minus sign and the local digits in Vietnamese', () => {
    const tv = createTranslator(vi);
    expect(formatSignedCredits(tv, 'vi', -1234.5)).toBe('\u22121.234,5 điểm');
    expect(formatSignedCredits(tv, 'vi', 120)).toBe('+120 điểm');
  });
});

describe('formatDay', () => {
  // Local noon, so the day is the same in every time zone.
  const iso = new Date(2026, 10, 29, 12).toISOString();

  it('spells the month out in Vietnamese, never the "thg" abbreviation', () => {
    const day = formatDay('vi', iso);
    expect(day).toBe('29 tháng 11, 2026');
    expect(day).not.toContain('thg');
  });

  it('keeps the short month in English and Chinese', () => {
    expect(formatDay('en', iso)).toBe('Nov 29, 2026');
    expect(formatDay('zh', iso)).toBe('2026年11月29日');
  });

  it('renders an unparseable value as itself', () => {
    expect(formatDay('vi', 'not a date')).toBe('not a date');
  });
});
