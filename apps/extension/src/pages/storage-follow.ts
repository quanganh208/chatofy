import type { PreferencesSync } from '@chatofy/api-client';
import type { UserPreferences } from '@chatofy/types';
import { PREFERENCES_KEY } from '../preferences-cache';
import { loadSiteEnablement, type SiteEnablement } from '../site-enablement';

/**
 * Following the records other contexts write while a tab page is open.
 *
 * The popup never needed this — it lives seconds — but a settings tab is left open
 * beside a call, and the overlay and the worker keep writing: the overlay switches
 * `outbound` and the pair, the worker records the pair and the voice into the
 * account cache. Each helper returns its unsubscribe.
 */

/** This machine's capture settings (`settings.ts`), by its storage key. */
const LOCAL_SETTINGS_KEY = 'chatofy.settings';
/** Where the extension may run (`site-enablement.ts`), by its storage key. */
const SITE_ENABLEMENT_KEY = 'chatofy.sites';

function onLocalKey(key: string, listener: (change: chrome.storage.StorageChange) => void) {
  const onChanged = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    const change = changes[key];
    if (area === 'local' && change !== undefined) listener(change);
  };
  chrome.storage.onChanged.addListener(onChanged);
  return () => chrome.storage.onChanged.removeListener(onChanged);
}

/** Calls back whenever the machine's own capture settings were written. Re-read with `loadSettings`. */
export function followLocalSettings(listener: () => void): () => void {
  return onLocalKey(LOCAL_SETTINGS_KEY, () => listener());
}

/** Calls back with the site enablement as stored now, normalised the way `loadSiteEnablement` reads it. */
export function followSiteEnablement(listener: (enablement: SiteEnablement) => void): () => void {
  return onLocalKey(SITE_ENABLEMENT_KEY, () => {
    void loadSiteEnablement().then(listener);
  });
}

/**
 * Hands the account cache to `store` when another context rewrote it, so this
 * page's store does not later write the cache back with an older copy.
 */
export function followCachedPreferences(store: PreferencesSync): () => void {
  return onLocalKey(PREFERENCES_KEY, (change) => {
    const next: unknown = change.newValue;
    if (next === undefined || next === null) return;
    if (JSON.stringify(next) === JSON.stringify(store.getState().preferences)) return;
    // `receive` re-parses it field by field; the cast only names the shape.
    store.receive(next as UserPreferences);
  });
}
