import { describe, expect, it } from 'vitest';
import { en, vi, zh } from '@chatofy/i18n';
import { UPDATE_ACTION_LABEL, UPDATE_FAILURE_VIEW } from './update-failure-view';
import type { UpdateFailureReason } from './update-package';

/** Every reason, listed by hand so a new one fails here until it is given a view. */
const REASONS: Record<UpdateFailureReason, true> = {
  unsupported: true,
  permission: true,
  'wrong-folder': true,
  'other-copy': true,
  'no-release': true,
  'not-newer': true,
  download: true,
  'bad-package': true,
  write: true,
};

describe('what the update page says when an update stops', () => {
  it('gives every reason the one next step that can get past it', () => {
    const actions = Object.fromEntries(
      Object.keys(REASONS).map((reason) => [
        reason,
        UPDATE_FAILURE_VIEW[reason as UpdateFailureReason].action,
      ]),
    );
    expect(actions).toEqual({
      unsupported: 'manual',
      permission: 'choose-folder',
      'wrong-folder': 'choose-folder',
      'other-copy': 'choose-folder',
      'no-release': 'up-to-date',
      'not-newer': 'up-to-date',
      download: 'retry',
      'bad-package': 'manual',
      write: 'retry',
    });
  });

  it('says what happened in one sentence, in every language', () => {
    for (const { cause } of Object.values(UPDATE_FAILURE_VIEW)) {
      for (const [name, words] of Object.entries({ en, vi, zh })) {
        const text = words[cause];
        expect(text, `${name} ${cause}`).toBeTruthy();
        // One sentence: a single full stop, at the end.
        expect(text.replace(/[.。]$/, ''), `${name} ${cause}`).not.toMatch(
          /[.。!?！？]\s|[。！？]/,
        );
      }
    }
  });

  it('labels every action in every language', () => {
    for (const label of Object.values(UPDATE_ACTION_LABEL)) {
      for (const words of [en, vi, zh]) expect(words[label]).toBeTruthy();
    }
  });
});
