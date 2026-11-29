// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  challengeFromNext,
  clearPendingExtensionConnect,
  readPendingExtensionConnect,
  savePendingExtensionConnect,
} from './pending-extension-connect';

/** A challenge kept for a new account survives register and verify, for 10 minutes. */
const CHALLENGE = 'B'.repeat(42) + '-';

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('the pending extension connect', () => {
  it('reads back a saved challenge', () => {
    savePendingExtensionConnect(CHALLENGE);
    expect(readPendingExtensionConnect()).toBe(CHALLENGE);
  });

  it('is still there just inside 10 minutes, and ignored after', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-28T10:00:00Z'));
    savePendingExtensionConnect(CHALLENGE);
    vi.setSystemTime(new Date('2026-11-28T10:09:59Z'));
    expect(readPendingExtensionConnect()).toBe(CHALLENGE);
    vi.setSystemTime(new Date('2026-11-28T10:10:01Z'));
    expect(readPendingExtensionConnect()).toBeNull();
  });

  it.each([
    ['too short', 'B'.repeat(42)],
    ['padded', 'B'.repeat(42) + '='],
    ['outside base64url', 'B'.repeat(42) + '/'],
  ])('ignores a challenge that is %s', (_label, challenge) => {
    savePendingExtensionConnect(challenge);
    expect(readPendingExtensionConnect()).toBeNull();
  });

  it('ignores an entry that is not what it saves', () => {
    localStorage.setItem('chatofy.pendingExtensionConnect', '{not json');
    expect(readPendingExtensionConnect()).toBeNull();
    localStorage.setItem(
      'chatofy.pendingExtensionConnect',
      JSON.stringify({ challenge: CHALLENGE, savedAt: 'yesterday' }),
    );
    expect(readPendingExtensionConnect()).toBeNull();
  });

  it('is gone once cleared', () => {
    savePendingExtensionConnect(CHALLENGE);
    clearPendingExtensionConnect();
    expect(readPendingExtensionConnect()).toBeNull();
  });
});

describe('challengeFromNext', () => {
  it('reads the challenge from a return to the connect page', () => {
    expect(challengeFromNext(`/extension/connect?challenge=${CHALLENGE}`)).toBe(CHALLENGE);
  });

  it.each([
    ['no next', undefined],
    ['another page', `/translate?challenge=${CHALLENGE}`],
    ['another origin', `https://evil.example/extension/connect?challenge=${CHALLENGE}`],
    ['a protocol-relative origin', `//evil.example/extension/connect?challenge=${CHALLENGE}`],
    ['a malformed challenge', '/extension/connect?challenge=short'],
    ['no challenge', '/extension/connect'],
  ])('is null for %s', (_label, next) => {
    expect(challengeFromNext(next)).toBeNull();
  });
});
