/**
 * The voice others hear this speaker's translation in, as a segmented control, with
 * the hint web shows under it. Chosen in the lobby; the call reads it at join.
 */

import { View } from 'react-native';
import type { Translate } from '@chatofy/i18n';
import type { VoiceGender } from '@chatofy/types/domain';
import { Text } from '@/components/ui/text';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { selectionTick } from '@/native/optional-native';

interface VoiceGenderPickerProps {
  t: Translate;
  value: VoiceGender;
  onChange: (gender: VoiceGender) => void;
}

const OPTIONS: { value: VoiceGender; labelKey: Parameters<Translate>[0] }[] = [
  { value: 'female', labelKey: 'common.conference.voiceFemale' },
  { value: 'male', labelKey: 'common.conference.voiceMale' },
];

export function VoiceGenderPicker({ t, value, onChange }: VoiceGenderPickerProps) {
  return (
    <View className="gap-2">
      <Text className="text-sm font-medium">{t('common.conference.translatedVoice')}</Text>
      <ToggleGroup
        type="single"
        value={value}
        accessibilityLabel={t('common.conference.translatedVoice')}
        onValueChange={(next) => {
          const option = OPTIONS.find((o) => o.value === next);
          if (option && option.value !== value) {
            selectionTick();
            onChange(option.value);
          }
        }}
      >
        {OPTIONS.map((opt) => (
          <ToggleGroupItem key={opt.value} value={opt.value} accessibilityLabel={t(opt.labelKey)}>
            <Text>{t(opt.labelKey)}</Text>
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <Text className="text-sm text-prose">{t('common.conference.translatedVoiceHint')}</Text>
    </View>
  );
}
