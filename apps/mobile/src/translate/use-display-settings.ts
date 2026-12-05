/**
 * The display settings as screen state: the account's `reading` object, shared with
 * web and Settings › Translation, read through the same preferences store every other
 * synced choice uses and written back one field at a time.
 */

import { useCallback, useMemo } from 'react';
import { updateAccountPreferences, useAccountPreferences } from '@/preferences/account-preferences';
import {
  displaySettingsPatch,
  parseDisplaySettings,
  type DisplaySettings,
} from './display-settings';

export function useDisplaySettings(): {
  display: DisplaySettings;
  change: (patch: Partial<DisplaySettings>) => void;
} {
  const { preferences } = useAccountPreferences();
  const display = useMemo(() => parseDisplaySettings(preferences.reading), [preferences.reading]);
  const change = useCallback((patch: Partial<DisplaySettings>) => {
    updateAccountPreferences(displaySettingsPatch(patch));
  }, []);
  return { display, change };
}
