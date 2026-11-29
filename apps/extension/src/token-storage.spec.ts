import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearTokens, onSignedInChanged } from './token-storage';

/**
 * The worker re-renders every meeting tab when this fires, so it must fire on a
 * session starting or ending and on nothing else — above all not on a refresh,
 * which replaces a token every few minutes of a call.
 */
describe('onSignedInChanged', () => {
  type Listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => void;
  let listeners: Listener[];

  beforeEach(() => {
    listeners = [];
    vi.stubGlobal('chrome', {
      storage: {
        onChanged: {
          addListener: (listener: Listener) => listeners.push(listener),
          removeListener: (listener: Listener) => {
            listeners = listeners.filter((l) => l !== listener);
          },
        },
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const change = (oldValue: unknown, newValue: unknown, area = 'local') => {
    for (const listener of listeners) {
      listener({ 'chatofy.accessToken': { oldValue, newValue } }, area);
    }
  };

  it('reports a sign-in, and a sign-out or failed refresh clearing the token', () => {
    const seen: boolean[] = [];
    onSignedInChanged((signedIn) => seen.push(signedIn));

    change(undefined, 'first');
    change('first', undefined);

    expect(seen).toEqual([true, false]);
  });

  it('ignores a refresh, other keys, other areas and empty strings', () => {
    const listener = vi.fn();
    onSignedInChanged(listener);

    change('old', 'renewed');
    change(undefined, '');
    change(undefined, 'token', 'session');
    for (const l of listeners) l({ 'chatofy.settings': { newValue: {} } }, 'local');

    expect(listener).not.toHaveBeenCalled();
  });

  it('stops after unsubscribing', () => {
    const listener = vi.fn();
    const off = onSignedInChanged(listener);
    off();

    change(undefined, 'token');

    expect(listener).not.toHaveBeenCalled();
  });
});

/**
 * Signing out takes everything fetched under the session with it, the interface
 * language included, so the next reader on this profile gets the browser's.
 */
describe('clearTokens', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('removes both tokens, the cached preferences and the interface language', async () => {
    const order: string[] = [];
    const remove = vi.fn((_keys: string[]) => {
      order.push('remove');
      return Promise.resolve();
    });
    const set = vi.fn((_values: Record<string, unknown>) => {
      order.push('set');
      return Promise.resolve();
    });
    vi.stubGlobal('chrome', { storage: { local: { remove, set } } });

    await clearTokens();

    // The change is stamped before the language goes, so an `/auth/me` answer
    // checking in between cannot land the old account's language after it.
    expect(order).toEqual(['set', 'remove']);
    expect(set).toHaveBeenCalledWith({ 'chatofy.localeChangedAt': expect.any(Number) as unknown });

    expect(remove).toHaveBeenCalledWith([
      'chatofy.accessToken',
      'chatofy.refreshToken',
      'chatofy.preferences',
      'chatofy.preferences.pending',
      'chatofy.locale',
    ]);
  });
});
