/**
 * The reading size this phone used to keep on its own (`chatofy.readingSize`, three
 * steps), carried into the account's `reading.textSize` once and then forgotten. It is
 * carried only when the account has no size yet: a size chosen on web already speaks
 * for the reader.
 */

import { useEffect } from 'react';
import * as SecureStore from 'expo-secure-store';
import { updateAccountPreferences, useAccountPreferences } from '@/preferences/account-preferences';
import { displaySettingsPatch, migratedTextSize } from './display-settings';

const KEY = 'chatofy.readingSize';

export function useMigrateRememberedReadingSize(): void {
  // The server's answer, not a cached copy: a cache older than a size chosen on web
  // would read as "no size yet" and let the old phone size overwrite it.
  const { preferences, loaded } = useAccountPreferences();
  const reading: unknown = preferences.reading;
  const accountHasSize = typeof reading === 'object' && reading !== null && 'textSize' in reading;

  useEffect(() => {
    if (!loaded) return;
    let stored: string | null;
    try {
      stored = SecureStore.getItem(KEY);
    } catch {
      return;
    }
    if (stored === null) return;
    const step = migratedTextSize(stored, accountHasSize);
    if (step !== null) updateAccountPreferences(displaySettingsPatch({ textSize: step }));
    SecureStore.deleteItemAsync(KEY).catch((err: unknown) =>
      console.log(`[translate] old reading size not cleared: ${String(err)}`),
    );
  }, [loaded, accountHasSize]);
}
