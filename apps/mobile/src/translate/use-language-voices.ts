/**
 * Each language's voice setup as screen state, read from the account's preferences
 * (synced with web and the extension) and written back as a patch of only the fields
 * that changed. Volume is the one field that also moves a running conversation: the
 * screen pushes it to the speaker as it is dragged.
 */

import { useCallback } from 'react';
import type { LanguageCode } from '@chatofy/types';
import { updateAccountPreferences, useAccountPreferences } from '@/preferences/account-preferences';
import {
  voicePatchOf,
  voiceSetupOf,
  withVoicePatch,
  type LanguageVoiceSetup,
} from './language-voice';

export function useLanguageVoices(): {
  setupFor: (language: LanguageCode) => LanguageVoiceSetup;
  change: (language: LanguageCode, patch: Partial<LanguageVoiceSetup>) => void;
} {
  const { preferences } = useAccountPreferences();

  const setupFor = useCallback(
    (language: LanguageCode) => voiceSetupOf(preferences, language),
    [preferences],
  );

  const change = useCallback(
    (language: LanguageCode, patch: Partial<LanguageVoiceSetup>) => {
      const shown = voiceSetupOf(preferences, language);
      const changed = voicePatchOf(shown, withVoicePatch(shown, patch));
      if (changed) updateAccountPreferences({ voices: { [language]: changed } });
    },
    [preferences],
  );

  return { setupFor, change };
}
