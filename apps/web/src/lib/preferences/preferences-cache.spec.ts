// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { defaultUserPreferences } from '@chatofy/types';
import {
  PREFERENCES_CACHE_KEY,
  accountPreferencesCache,
  cachedUserId,
  forgetAccountPreferences,
  readCachedTheme,
  writeVisitorTheme,
} from './preferences-cache';

const DOC = { ...defaultUserPreferences('en'), theme: 'dark' as const };
const raw = () => JSON.parse(localStorage.getItem(PREFERENCES_CACHE_KEY) ?? 'null') as unknown;

beforeEach(() => localStorage.clear());

describe('the preferences cache', () => {
  it("serves one account's copy to that account only", () => {
    // On a shared browser the last person's setup is not the next person's.
    void accountPreferencesCache('user-a').write(DOC);
    expect(accountPreferencesCache('user-a').read()).toEqual(DOC);
    expect(accountPreferencesCache('user-b').read()).toBeNull();
    expect(cachedUserId()).toBe('user-a');
  });

  it('keeps the theme, and only the theme, when the account is forgotten', () => {
    void accountPreferencesCache('user-a').write(DOC);
    forgetAccountPreferences();
    expect(raw()).toEqual({ userId: null, preferences: { theme: 'dark' } });
    expect(accountPreferencesCache('user-a').read()).toBeNull();
    expect(readCachedTheme()).toBe('dark');
  });

  it("never lets a visitor's theme into an account", () => {
    writeVisitorTheme('light');
    expect(readCachedTheme()).toBe('light');
    expect(cachedUserId()).toBeNull();
    expect(accountPreferencesCache('user-a').read()).toBeNull();
  });

  it('reads anything unreadable as no cache and the machine theme', () => {
    for (const value of ['{not json', '7', JSON.stringify({ userId: 3, preferences: 'x' })]) {
      localStorage.setItem(PREFERENCES_CACHE_KEY, value);
      expect(readCachedTheme()).toBe('system');
      expect(cachedUserId()).toBeNull();
    }
  });
});

describe('unsent changes', () => {
  it('are kept under their account, beside the document, and survive its next write', () => {
    const cache = accountPreferencesCache('user-a');
    void cache.write(DOC);
    void cache.writePending!({ contexts: { tab: { patch: { theme: 'light' }, at: 1 } } });
    void cache.write({ ...DOC, translateMode: 'two-way' });
    expect(cache.readPending!()).toEqual({
      contexts: { tab: { patch: { theme: 'light' }, at: 1 } },
    });
    expect(cache.read()).toMatchObject({ translateMode: 'two-way' });
    expect(accountPreferencesCache('user-b').readPending!()).toBeNull();
  });

  it('are kept even before the document is, and cleared on null', () => {
    const cache = accountPreferencesCache('user-a');
    void cache.writePending!({ contexts: { tab: { patch: { theme: 'light' }, at: 1 } } });
    expect(cache.readPending!()).toEqual({
      contexts: { tab: { patch: { theme: 'light' }, at: 1 } },
    });
    expect(cache.read()).toBeNull();
    void cache.write(DOC);
    void cache.writePending!(null);
    expect(cache.readPending!()).toBeNull();
    expect(cache.read()).toEqual(DOC);
  });

  it('are forgotten with the account on sign-out', () => {
    const cache = accountPreferencesCache('user-a');
    void cache.write(DOC);
    void cache.writePending!({ contexts: { tab: { patch: { translateMode: 'two-way' }, at: 1 } } });
    forgetAccountPreferences();
    expect(raw()).toEqual({ userId: null, preferences: { theme: 'dark' } });
  });
});
