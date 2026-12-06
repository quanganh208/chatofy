import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CHAT_GROUP_GAP_MS, chatClock, startsChatGroup } from './chat-groups.ts';
import { initials } from './initials.ts';

describe('initials', () => {
  it('takes the first and last word', () => {
    assert.equal(initials('UX Audit A'), 'UA');
    assert.equal(initials('nguyễn văn an'), 'NA');
  });

  it('takes one letter from a single word', () => {
    assert.equal(initials('Lan'), 'L');
  });

  it('ignores surrounding and repeated spaces, and is empty for no name', () => {
    assert.equal(initials('  Mai   Anh  '), 'MA');
    assert.equal(initials('   '), '');
  });
});

describe('startsChatGroup', () => {
  const at = (socketId: string, sentAt: number) => ({ socketId, sentAt });

  it('opens a group on the first message and on a new sender', () => {
    const messages = [at('a', 0), at('a', 1000), at('b', 2000), at('a', 3000)];
    assert.deepEqual(
      messages.map((_, i) => startsChatGroup(messages, i)),
      [true, false, true, true],
    );
  });

  it('opens a group after a pause of over two minutes, not at exactly two', () => {
    const messages = [at('a', 0), at('a', CHAT_GROUP_GAP_MS), at('a', CHAT_GROUP_GAP_MS * 2 + 1)];
    assert.deepEqual(
      messages.map((_, i) => startsChatGroup(messages, i)),
      [true, false, true],
    );
  });

  it('says no for an index past the end', () => {
    assert.equal(startsChatGroup([], 0), false);
  });
});

describe('chatClock', () => {
  it('writes hours and minutes', () => {
    const sentAt = new Date(2026, 11, 5, 9, 7).getTime();
    assert.match(chatClock(sentAt, 'en-GB'), /09:07/);
  });

  it('answers empty instead of throwing on a locale it cannot read', () => {
    assert.equal(chatClock(0, 'not a locale!!'), '');
  });
});
