/**
 * What the phone does around a running call: the room takes the whole screen (no
 * tab bar), the screen stays awake mid-sentence, and — while the call is live — a
 * foreground service keeps the microphone open in the background (Android silences
 * a backgrounded app's recordings otherwise). The service covers a reconnect too, so
 * a network blip in the background does not cut it.
 */

import { useEffect } from 'react';
import type { Translate } from '@chatofy/i18n';
import { useImmersiveChrome } from '@/navigation/use-immersive-chrome';
import { setKeepAwake } from '@/native/optional-native';
import {
  startMeetingForegroundService,
  stopMeetingForegroundService,
} from '../../modules/meeting-foreground-service';

export function useCallScreenChrome(callLive: boolean, t: Translate): void {
  useImmersiveChrome('conference', true);
  useEffect(() => {
    setKeepAwake(true);
    return () => setKeepAwake(false);
  }, []);

  useEffect(() => {
    if (!callLive) return;
    startMeetingForegroundService(
      t('mobile.conference.ongoingTitle'),
      t('mobile.conference.ongoingBody'),
    );
    return stopMeetingForegroundService;
    // `t` because the notification is worded in the interface language.
  }, [callLive, t]);
}
