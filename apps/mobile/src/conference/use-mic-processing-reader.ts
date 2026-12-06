/**
 * A stable reader of the microphone processing chosen in Settings, for a recorder
 * that reads it each time it opens rather than at render — so a reconnect, or a
 * meter reopened after a toggle, opens the way Settings says now.
 */

import { useCallback, useEffect, useRef } from 'react';
import type { MicProcessing } from '@chatofy/types';
import { useTranslateSettings } from '@/translate/use-translate-settings';

export function useMicProcessingReader(): () => MicProcessing {
  const { settings } = useTranslateSettings();
  const ref = useRef(settings.micProcessing);
  useEffect(() => {
    ref.current = settings.micProcessing;
  }, [settings.micProcessing]);
  return useCallback(() => ref.current, []);
}
