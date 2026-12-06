/**
 * Keeps a running conversation's speaker at the account's saved volumes, whichever
 * screen moved them: the Translate voice sheet, or Settings › Translation opened over
 * a conversation. Both write the one preferences document this reads, so there is no
 * second channel between the screens. The first render of a run pushes nothing: the
 * session reads every volume itself as it builds each stage.
 */

import { useEffect, useMemo, useRef } from 'react';
import type { LanguageCode } from '@chatofy/types';
import type { LanguageVoiceSetup } from './language-voice';
import { volumePushes, volumesOf, type LanguageVolumes } from './live-volume-changes';

export function useLiveVolumes({
  running,
  setupFor,
  oneWayTarget,
  setVolume,
}: {
  running: boolean;
  setupFor: (language: LanguageCode) => LanguageVoiceSetup;
  oneWayTarget: LanguageCode;
  setVolume: (volume: number, language?: LanguageCode) => void;
}): void {
  const volumes = useMemo(() => volumesOf((language) => setupFor(language).volume), [setupFor]);
  const heardRef = useRef<LanguageVolumes | null>(null);
  useEffect(() => {
    if (!running) {
      heardRef.current = null;
      return;
    }
    const before = heardRef.current;
    heardRef.current = volumes;
    if (!before) return;
    for (const push of volumePushes(before, volumes, oneWayTarget)) {
      setVolume(push.volume, push.language);
    }
  }, [running, volumes, oneWayTarget, setVolume]);
}
