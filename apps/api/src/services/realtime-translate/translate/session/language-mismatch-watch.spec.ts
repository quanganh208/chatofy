import { describe, expect, it, vi } from 'vitest';
import {
  AUTO_DETECT,
  languagePairOf,
  type LanguageCode,
  type LanguagePair,
} from '@chatofy/types';
import {
  LanguageMismatchWatch,
  MISMATCH_MAX_CHECKS,
  MISMATCH_MIN_SPEECH_MS,
  MISMATCH_STREAK,
  MismatchStreak,
  watchedPair,
  type LanguageMismatchWatchDeps,
} from './language-mismatch-watch';
import type { HeardLanguage } from './turn-language-decision';
import { LID_CONFIDENT_AT } from './turn-tuning';

const EN_VI = languagePairOf('en', 'vi');

const heard = (
  language: LanguageCode,
  confidence: number | null = 0.97,
  speechMs: number | undefined = 3_000,
): HeardLanguage => ({
  language,
  confidence,
  ...(speechMs === undefined ? {} : { speechMs }),
});

describe('watchedPair', () => {
  const start = (
    languagePair: {
      source: LanguageCode | typeof AUTO_DETECT;
      target: LanguageCode;
    },
    extra: { twoWay?: boolean; languageMismatchHint?: boolean } = {},
  ) => ({ languagePair, languageMismatchHint: true, ...extra });

  it('watches a declared one-way vi/en pair that asked', () => {
    expect(
      watchedPair(start({ source: 'en', target: 'vi' }), 'declared'),
    ).toEqual(EN_VI);
    expect(
      watchedPair(start({ source: 'vi', target: 'en' }), 'declared'),
    ).toEqual(languagePairOf('vi', 'en'));
  });

  it('watches nothing without the opt-in', () => {
    expect(
      watchedPair(
        start(
          { source: 'en', target: 'vi' },
          { languageMismatchHint: undefined },
        ),
        'declared',
      ),
    ).toBeNull();
    expect(
      watchedPair(
        start({ source: 'en', target: 'vi' }, { languageMismatchHint: false }),
        'declared',
      ),
    ).toBeNull();
  });

  it('watches no pair with a Chinese side', () => {
    expect(
      watchedPair(start({ source: 'en', target: 'zh' }), 'declared'),
    ).toBeNull();
    expect(
      watchedPair(start({ source: 'zh', target: 'vi' }), 'declared'),
    ).toBeNull();
  });

  it('watches no auto-detect, detect-mode or two-way session', () => {
    expect(
      watchedPair(start({ source: AUTO_DETECT, target: 'vi' }), 'declared'),
    ).toBeNull();
    expect(
      watchedPair(start({ source: AUTO_DETECT, target: 'vi' }), 'detect'),
    ).toBeNull();
    expect(
      watchedPair(start({ source: 'en', target: 'vi' }), 'two-way'),
    ).toBeNull();
    // A two-way start run one-way for capacity still asked for both sides.
    expect(
      watchedPair(
        start({ source: 'en', target: 'vi' }, { twoWay: true }),
        'declared',
      ),
    ).toBeNull();
  });
});

describe('MismatchStreak', () => {
  it(`hints on the ${MISMATCH_STREAK}rd consecutive confident turn in the target, once`, () => {
    const streak = new MismatchStreak(EN_VI);
    expect(streak.observe(heard('vi'))).toBeNull();
    expect(streak.observe(heard('vi'))).toBeNull();
    expect(streak.observe(heard('vi'))).toBe('vi');
    expect(streak.open).toBe(false);
    expect(streak.observe(heard('vi'))).toBeNull();
    expect(streak.observe(heard('vi'))).toBeNull();
    expect(streak.observe(heard('vi'))).toBeNull();
  });

  it('resets on a turn in the source', () => {
    const streak = new MismatchStreak(EN_VI);
    streak.observe(heard('vi'));
    streak.observe(heard('vi'));
    expect(streak.observe(heard('en', 0.55))).toBeNull();
    expect(streak.observe(heard('vi'))).toBeNull();
    expect(streak.observe(heard('vi'))).toBeNull();
    expect(streak.observe(heard('vi'))).toBe('vi');
  });

  it('resets on a target turn that is not confident enough', () => {
    const streak = new MismatchStreak(EN_VI);
    streak.observe(heard('vi'));
    streak.observe(heard('vi'));
    expect(streak.observe(heard('vi', LID_CONFIDENT_AT - 0.01))).toBeNull();
    streak.observe(heard('vi'));
    expect(streak.observe(heard('vi'))).toBeNull();
    expect(streak.observe(heard('vi', LID_CONFIDENT_AT))).toBe('vi');
  });

  it('ignores short turns and unidentified answers without breaking the run', () => {
    const streak = new MismatchStreak(EN_VI);
    streak.observe(heard('vi'));
    // Short, in the source: would reset if it counted.
    expect(
      streak.observe(heard('en', 0.99, MISMATCH_MIN_SPEECH_MS - 1)),
    ).toBeNull();
    // Busy or gated: the sidecar decoded as declared and said nothing.
    expect(streak.observe(heard('en', null))).toBeNull();
    expect(streak.observe(null)).toBeNull();
    streak.observe(heard('vi'));
    expect(streak.observe(heard('vi', 0.95, MISMATCH_MIN_SPEECH_MS))).toBe(
      'vi',
    );
  });

  it(`stops after ${MISMATCH_MAX_CHECKS} identified turns without a hint`, () => {
    const streak = new MismatchStreak(EN_VI);
    for (let i = 0; i < MISMATCH_MAX_CHECKS; i += 1)
      streak.observe(heard('en'));
    expect(streak.open).toBe(false);
    for (let i = 0; i < MISMATCH_STREAK; i += 1)
      expect(streak.observe(heard('vi'))).toBeNull();
  });
});

/** A watch over a scripted identifier; `answer` decides what each check hears. */
function makeWatch(
  answer: (
    call: number,
  ) => Promise<HeardLanguage | null> | HeardLanguage | null,
  overrides: Partial<LanguageMismatchWatchDeps<object>> = {},
) {
  const notified: Array<{
    socket: object;
    pair: LanguagePair;
    detected: LanguageCode;
  }> = [];
  let calls = 0;
  const identify = vi.fn(() => Promise.resolve(answer(calls++)));
  const onError = vi.fn();
  const watch = new LanguageMismatchWatch<object>({
    identify,
    identifiable: () => ['vi', 'en'],
    notify: (socket, pair, detected) =>
      notified.push({ socket, pair, detected }),
    isGone: () => false,
    onError,
    ...overrides,
  });
  return { watch, identify, notified, onError };
}

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
const wav = () => Buffer.alloc(4);

describe('LanguageMismatchWatch', () => {
  it('notifies exactly once after three confident mismatches', async () => {
    const { watch, notified } = makeWatch(() => heard('vi'));
    const socket = {};
    for (let i = 0; i < 6; i += 1) {
      watch.check(socket, EN_VI, 3, wav);
      await flush();
    }
    expect(notified).toEqual([{ socket, pair: EN_VI, detected: 'vi' }]);
  });

  it('never identifies a turn whose audio is shorter than the floor', async () => {
    const { watch, identify } = makeWatch(() => heard('vi'));
    const build = vi.fn(wav);
    watch.check({}, EN_VI, (MISMATCH_MIN_SPEECH_MS - 1) / 1000, build);
    await flush();
    expect(identify).not.toHaveBeenCalled();
    expect(build).not.toHaveBeenCalled();
  });

  it('runs one check at a time, skipping turns that finish meanwhile', async () => {
    let release!: (value: HeardLanguage) => void;
    const { watch, identify } = makeWatch(
      () => new Promise<HeardLanguage>((resolve) => (release = resolve)),
    );
    const a = {};
    const b = {};
    watch.check(a, EN_VI, 3, wav);
    watch.check(a, EN_VI, 3, wav);
    watch.check(b, EN_VI, 3, wav);
    expect(identify).toHaveBeenCalledTimes(1);
    release(heard('vi'));
    await flush();
    watch.check(b, EN_VI, 3, wav);
    expect(identify).toHaveBeenCalledTimes(2);
  });

  it('does not check when the engine cannot identify both languages', async () => {
    for (const identifiable of [null, [], ['vi']] as const) {
      const { watch, identify } = makeWatch(() => heard('vi'), {
        identifiable: () => identifiable,
      });
      watch.check({}, EN_VI, 3, wav);
      await flush();
      expect(identify).not.toHaveBeenCalled();
    }
  });

  it('reports a failed check and keeps watching', async () => {
    const { watch, notified, onError } = makeWatch((call) => {
      if (call === 1) throw new Error('sidecar 503');
      return heard('vi');
    });
    const socket = {};
    for (let i = 0; i < 4; i += 1) {
      watch.check(socket, EN_VI, 3, wav);
      await flush();
    }
    expect(onError).toHaveBeenCalledTimes(1);
    expect(notified).toHaveLength(1);
  });

  it('starts afresh on a different pair, and may hint on it too', async () => {
    const { watch, notified } = makeWatch((call) =>
      heard(call < 2 ? 'vi' : 'en'),
    );
    const socket = {};
    const VI_EN = languagePairOf('vi', 'en');
    watch.check(socket, EN_VI, 3, wav);
    await flush();
    watch.check(socket, EN_VI, 3, wav);
    await flush();
    for (let i = 0; i < 3; i += 1) {
      watch.check(socket, VI_EN, 3, wav);
      await flush();
    }
    expect(notified).toEqual([{ socket, pair: VI_EN, detected: 'en' }]);
  });

  it('tells a gone client nothing', async () => {
    const { watch, notified } = makeWatch(() => heard('vi'), {
      isGone: () => true,
    });
    const socket = {};
    for (let i = 0; i < 3; i += 1) {
      watch.check(socket, EN_VI, 3, wav);
      await flush();
    }
    expect(notified).toHaveLength(0);
  });

  it('carries the evidence to a reconnected socket, so a hint is not sent twice', async () => {
    const { watch, notified } = makeWatch(() => heard('vi'));
    const old = {};
    const replacement = {};
    for (let i = 0; i < 3; i += 1) {
      watch.check(old, EN_VI, 3, wav);
      await flush();
    }
    watch.adopt(old, replacement);
    for (let i = 0; i < 3; i += 1) {
      watch.check(replacement, EN_VI, 3, wav);
      await flush();
    }
    expect(notified).toHaveLength(1);
  });
});
