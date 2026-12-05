/**
 * What the translate screen asks of the app around it while a conversation runs, and
 * the tools it puts in the header.
 */

import { useCallback, useEffect } from 'react';
import { View } from 'react-native';
import { useFocusEffect, useNavigation } from 'expo-router';
import { Maximize2, Settings2 } from 'lucide-react-native';
import { HeaderAction } from '@/components/ui/header-action';
import { useT } from '@/i18n/locale-provider';
import { useImmersiveChrome } from '@/navigation/use-immersive-chrome';
import { setKeepAwake } from '@/native/optional-native';
import { useHoldAccountPreferences } from '@/preferences/use-hold-account-preferences';

interface Input {
  running: boolean;
  stop: () => void;
  onDisplaySettings: () => void;
  onCaptions: () => void;
}

export function useTranslateScreenChrome({
  running,
  stop,
  onDisplaySettings,
  onCaptions,
}: Input): void {
  const t = useT();
  const navigation = useNavigation();

  // Switching tabs ends the conversation (and frees the microphone for a meeting).
  useFocusEffect(useCallback(() => () => stop(), [stop]));
  // A voice changed on another device waits for the next start, not the middle of a sentence.
  useHoldAccountPreferences(running);
  // The bar would sit under the microphone button while a conversation runs.
  useImmersiveChrome('translate', running);
  // A conversation must not be cut off by the phone going to sleep mid-sentence.
  useEffect(() => {
    setKeepAwake(running);
    return () => setKeepAwake(false);
  }, [running]);

  // Display settings and full-screen captions sit at the header's right, where a
  // phone app keeps a screen's own tools.
  useEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <View className="flex-row">
          <HeaderAction
            icon={Settings2}
            label={t('web.translate.displaySettings')}
            onPress={onDisplaySettings}
          />
          <HeaderAction
            icon={Maximize2}
            label={t('web.translate.fullscreen')}
            onPress={onCaptions}
          />
        </View>
      ),
    });
  }, [navigation, t, onDisplaySettings, onCaptions]);
}
