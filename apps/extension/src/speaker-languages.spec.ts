import { describe, expect, it } from 'vitest';
import { createTranslator, en, vi as viMessages, zh } from '@chatofy/i18n';
import { defaultUserPreferences, type SessionLanguagePair } from '@chatofy/types';
import {
  callDirectionsOf,
  canDetectOtherFor,
  compactDirectionsOf,
  directionLinesOf,
  firstRunPair,
  pairOfSpeakers,
  speakerSummaryOf,
  speakersOf,
  swappedSpeakers,
  withMyLanguage,
  withOtherLanguage,
} from './speaker-languages';

const EN_TO_VI: SessionLanguagePair = { source: 'en', target: 'vi' };
const DETECT_TO_VI: SessionLanguagePair = { source: 'detect', target: 'vi' };

describe('who speaks what, as the stored pair', () => {
  it('reads the target as the user and the source as the others', () => {
    expect(speakersOf(EN_TO_VI)).toEqual({ me: 'vi', other: 'en' });
    expect(speakersOf(DETECT_TO_VI)).toEqual({ me: 'vi', other: 'detect' });
  });

  it('stores "you speak X, they speak Y" as { source: Y, target: X }', () => {
    expect(pairOfSpeakers({ me: 'vi', other: 'en' })).toEqual(EN_TO_VI);
    expect(pairOfSpeakers({ me: 'en', other: 'zh' })).toEqual({ source: 'zh', target: 'en' });
  });

  it('round-trips every representable pair', () => {
    for (const pair of [EN_TO_VI, DETECT_TO_VI, { source: 'vi', target: 'zh' } as const]) {
      expect(pairOfSpeakers(speakersOf(pair))).toEqual(pair);
    }
  });

  it('never stores "detect" beside a language it cannot be detected into', () => {
    expect(pairOfSpeakers({ me: 'zh', other: 'detect' })).toEqual({ source: 'vi', target: 'zh' });
  });
});

describe('picking one row', () => {
  it('changes only the user’s language when it is free', () => {
    expect(withMyLanguage(EN_TO_VI, 'zh')).toEqual({ source: 'en', target: 'zh' });
  });

  it('swaps when the user picks what the others speak', () => {
    expect(withMyLanguage(EN_TO_VI, 'en')).toEqual({ source: 'vi', target: 'en' });
    expect(withOtherLanguage(EN_TO_VI, 'vi')).toEqual({ source: 'vi', target: 'en' });
  });

  it('keeps the pair when the same language is picked again', () => {
    expect(withMyLanguage(EN_TO_VI, 'vi')).toBe(EN_TO_VI);
    expect(withOtherLanguage(DETECT_TO_VI, 'detect')).toBe(DETECT_TO_VI);
  });

  it('lets the others be detected only into an identifiable language', () => {
    expect(canDetectOtherFor('vi')).toBe(true);
    expect(canDetectOtherFor('en')).toBe(true);
    expect(canDetectOtherFor('zh')).toBe(false);
    expect(withOtherLanguage(EN_TO_VI, 'detect')).toEqual(DETECT_TO_VI);
    expect(withOtherLanguage({ source: 'en', target: 'zh' }, 'detect')).toEqual({
      source: 'vi',
      target: 'zh',
    });
  });

  it('drops a detect the user’s new language cannot hold', () => {
    expect(withMyLanguage(DETECT_TO_VI, 'zh')).toEqual({ source: 'vi', target: 'zh' });
    expect(withMyLanguage(DETECT_TO_VI, 'en')).toEqual({ source: 'detect', target: 'en' });
  });

  it('keeps the user on a concrete language when the others take theirs from detect', () => {
    expect(withOtherLanguage(DETECT_TO_VI, 'vi')).toEqual({ source: 'vi', target: 'en' });
  });

  it('swaps the two rows, and refuses to while the others are detected', () => {
    expect(swappedSpeakers(EN_TO_VI)).toEqual({ source: 'vi', target: 'en' });
    expect(swappedSpeakers(DETECT_TO_VI)).toBeUndefined();
  });
});

describe('the first-run guess', () => {
  it.each([
    ['vi', { source: 'en', target: 'vi' }],
    ['en', { source: 'vi', target: 'en' }],
    ['zh', { source: 'en', target: 'zh' }],
  ] as const)('takes a %s reader to speak their interface language', (locale, pair) => {
    expect(firstRunPair(locale)).toEqual(pair);
    expect(speakersOf(firstRunPair(locale)).me).toBe(locale);
  });

  it('is the pair the server gives a new account, so the first sync changes nothing', () => {
    for (const locale of ['vi', 'en', 'zh'] as const) {
      expect(firstRunPair(locale)).toEqual(defaultUserPreferences(locale).pairs.extension);
    }
  });
});

describe('the two directions', () => {
  it('reverses a declared pair for the user’s own speech', () => {
    expect(callDirectionsOf(EN_TO_VI, true)).toEqual({
      inbound: { heard: ['en'], read: 'vi' },
      outbound: { spoken: 'vi', heard: 'en', on: true },
    });
  });

  it('with detect, hears either identifiable language and sends the user’s into the other', () => {
    expect(callDirectionsOf(DETECT_TO_VI, false)).toEqual({
      inbound: { heard: ['vi', 'en'], read: 'vi' },
      outbound: { spoken: 'vi', heard: 'en', on: false },
    });
  });

  const tvi = createTranslator(viMessages);
  const ten = createTranslator(en);

  it('says both lines in Vietnamese, names in lower case mid-sentence', () => {
    expect(directionLinesOf(EN_TO_VI, true, tvi, 'vi')).toEqual({
      inbound: 'Họ nói tiếng Anh → bạn đọc tiếng Việt',
      outbound: 'Bạn nói tiếng Việt → họ nghe tiếng Anh',
    });
  });

  it('says the user is heard untranslated while their leg is off', () => {
    const { outbound } = directionLinesOf(EN_TO_VI, false, tvi, 'vi');
    expect(outbound).toBe(tvi('extension.languagePair.outboundOff', { from: 'tiếng Việt' }));
    expect(outbound).not.toContain('tiếng Anh');
  });

  it('lists what the others may speak when it is detected', () => {
    expect(directionLinesOf(DETECT_TO_VI, true, ten, 'en')).toEqual({
      inbound: 'They speak Vietnamese or English → you read Vietnamese',
      outbound: 'You speak Vietnamese → they hear English',
    });
  });

  it('reads in Chinese too', () => {
    const lines = directionLinesOf(
      { source: 'en', target: 'zh' },
      true,
      createTranslator(zh),
      'zh',
    );
    expect(lines.inbound).toContain(zh['common.languageName.en']);
    expect(lines.outbound).toContain(zh['common.languageName.zh']);
  });

  it('puts both directions on one short line for the panel, in both mic states', () => {
    expect(compactDirectionsOf(EN_TO_VI, true, tvi)).toBe('Họ: Anh → Việt · Bạn: Việt → Anh');
    expect(compactDirectionsOf(EN_TO_VI, false, tvi)).toBe('Họ: Anh → Việt · Bạn: không dịch');
    expect(compactDirectionsOf(EN_TO_VI, true, ten)).toBe('Them: EN → VI · You: VI → EN');
    expect(compactDirectionsOf(DETECT_TO_VI, false, ten)).toBe(
      'Them: VI or EN → VI · You: not translated',
    );
  });

  it('sums the pair up in one phrase', () => {
    expect(speakerSummaryOf(EN_TO_VI, tvi, 'vi')).toBe(
      'Bạn nói tiếng Việt, người kia nói tiếng Anh',
    );
    expect(speakerSummaryOf(DETECT_TO_VI, ten, 'en')).toBe(
      'You speak Vietnamese, they speak Vietnamese or English',
    );
  });
});
