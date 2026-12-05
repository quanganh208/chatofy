/**
 * The display settings as screen state: the account's `reading` object, shared with
 * web's translate pages, read through the same preferences store every other
 * synced choice uses and written back one field at a time.
 */

import { useCallback, useMemo } from 'react';
import { updateAccountPreferences, useAccountPreferences } from '@/preferences/account-preferences';
import {
  displaySettingsPatch,
  parseDisplaySettings,
  type DisplaySettings,
} from './display-settings';
import { useMigrateRememberedReadingSize } from './migrate-remembered-reading-size';

export function useDisplaySettings(): {
  display: DisplaySettings;
  change: (patch: Partial<DisplaySettings>) => void;
} {
  const { preferences } = useAccountPreferences();
  useMigrateRememberedReadingSize();
  const display = useMemo(() => parseDisplaySettings(preferences.reading), [preferences.reading]);
  const change = useCallback((patch: Partial<DisplaySettings>) => {
    updateAccountPreferences(displaySettingsPatch(patch));
  }, []);
  return { display, change };
}
