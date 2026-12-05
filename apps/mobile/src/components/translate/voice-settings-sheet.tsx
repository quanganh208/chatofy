/**
 * The voice settings of every language this conversation may speak, one section per
 * language under web's "Voice for {language}" heading — on web, a popover per panel
 * header; here one sheet, since both sit behind the dock's Voice button.
 */

import { View } from 'react-native';
import type { LanguageCode } from '@chatofy/types';
import { Text } from '@/components/ui/text';
import { useT } from '@/i18n/locale-provider';
import type { LanguageVoiceSetup } from '@/translate/language-voice';
import { languageNameKey } from '@/translate/status-text';
import { BottomSheet } from '@/ui/components/bottom-sheet';
import { LanguageVoicePanel } from './language-voice-panel';

interface VoiceSettingsSheetProps {
  visible: boolean;
  onClose: () => void;
  languages: readonly LanguageCode[];
  running: boolean;
  setupFor: (language: LanguageCode) => LanguageVoiceSetup;
  onChange: (language: LanguageCode, patch: Partial<LanguageVoiceSetup>) => void;
  onVolume: (language: LanguageCode, volume: number) => void;
}

export function VoiceSettingsSheet({
  visible,
  onClose,
  languages,
  running,
  setupFor,
  onChange,
  onVolume,
}: VoiceSettingsSheetProps) {
  const t = useT();
  return (
    <BottomSheet
      visible={visible}
      title={t('web.translate.voiceSettings')}
      closeLabel={t('web.chrome.close')}
      onClose={onClose}
    >
      <View className="gap-8 pt-2">
        {languages.map((language) => {
          const setup = setupFor(language);
          const heading = t('web.translate.voiceSettingsFor', {
            language: t(languageNameKey(language)),
          });
          return (
            <View key={language} className="gap-4">
              <Text
                className="text-md font-semibold"
                accessibilityRole="header"
                accessibilityLabel={`${heading}: ${t(setup.speak ? 'web.translate.speakOn' : 'web.translate.speakOff')}`}
              >
                {heading}
              </Text>
              <LanguageVoicePanel
                language={language}
                setup={setup}
                running={running}
                onChange={(patch) => onChange(language, patch)}
                onVolume={(volume) => onVolume(language, volume)}
              />
            </View>
          );
        })}
      </View>
    </BottomSheet>
  );
}
