import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_MIC_PROCESSING } from '@chatofy/types';
import { saveSettings } from '../settings';
import { saveSiteEnablement } from '../site-enablement';
import { followLocalSettings, followSiteEnablement } from './storage-follow';

/**
 * The follow helpers name two storage keys their owning modules keep private. The
 * check that the copies are right is to write through the owners and watch the
 * helpers fire: a key that drifted would leave a settings tab silently stale.
 */

type Listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => void;

const store = new Map<string, unknown>();
const listeners = new Set<Listener>();

beforeEach(() => {
  store.clear();
  listeners.clear();
  (globalThis as { chrome?: unknown }).chrome = {
    storage: {
      local: {
        get: (key: string) => Promise.resolve(store.has(key) ? { [key]: store.get(key) } : {}),
        set: (items: Record<string, unknown>) => {
          const changes: Record<string, chrome.storage.StorageChange> = {};
          for (const [key, value] of Object.entries(items)) {
            changes[key] = { oldValue: store.get(key), newValue: value };
            store.set(key, value);
          }
          for (const listener of listeners) listener(changes, 'local');
          return Promise.resolve();
        },
      },
      onChanged: {
        addListener: (listener: Listener) => listeners.add(listener),
        removeListener: (listener: Listener) => listeners.delete(listener),
      },
    },
  };
});

describe('following other contexts’ writes', () => {
  it('fires on a write of the machine’s capture settings', async () => {
    const seen = vi.fn();
    const stop = followLocalSettings(seen);
    await saveSettings({
      outbound: true,
      reportMetrics: false,
      micProcessing: DEFAULT_MIC_PROCESSING,
    });
    expect(seen).toHaveBeenCalledTimes(1);
    stop();
    expect(listeners.size).toBe(0);
  });

  it('hands over the site enablement as stored', async () => {
    const seen = vi.fn();
    followSiteEnablement(seen);
    await saveSiteEnablement({ enabled: false, disabledSites: ['zoom.us'] });
    await vi.waitFor(() =>
      expect(seen).toHaveBeenCalledWith({ enabled: false, disabledSites: ['zoom.us'] }),
    );
  });

  it('ignores keys it does not follow', async () => {
    const seen = vi.fn();
    followLocalSettings(seen);
    followSiteEnablement(seen);
    await chrome.storage.local.set({ 'chatofy.other': 1 });
    expect(seen).not.toHaveBeenCalled();
  });
});
