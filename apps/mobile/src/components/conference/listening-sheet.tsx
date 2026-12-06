/**
 * Captions and sound, inside the call — web's listening menu as a sheet: captions on
 * or off, their size (S to XL, off while captions are), and how loud the other
 * people's own voices are next to the translation, with the hint on why to lower it.
 *
 * Every control is personal: nothing here is sent to the other people. The choices
 * are kept in the account's `call` preferences, so the laptop and the phone read a
 * call the same way. None of it is the accent: Leave stays the screen's one fill.
 */

import { View } from 'react-native';
import type { Translate } from '@chatofy/i18n';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { Text } from '@/components/ui/text';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import {
  CAPTION_SIZE_OPTIONS,
  volumePercent,
  type CallPreferences,
} from '@/conference/call-preferences';
import { selectionTick } from '@/native/optional-native';
import { BottomSheet } from '@/ui/components/bottom-sheet';

interface ListeningSheetProps {
  t: Translate;
  visible: boolean;
  prefs: CallPreferences;
  onChange: (patch: Partial<CallPreferences>) => void;
  onClose: () => void;
}

export function ListeningSheet({ t, visible, prefs, onChange, onClose }: ListeningSheetProps) {
  return (
    <BottomSheet
      visible={visible}
      title={t('web.conference.soundCaptionsTitle')}
      closeLabel={t('web.chrome.close')}
      onClose={onClose}
    >
      <View className="gap-6">
        <Switch
          label={t('web.conference.captionsShow')}
          value={prefs.captions}
          onValueChange={(captions) => onChange({ captions })}
        />

        <View className="gap-2">
          <Text
            className={
              prefs.captions ? 'text-sm font-medium' : 'text-sm font-medium text-muted-foreground'
            }
          >
            {t('web.conference.captionSize')}
          </Text>
          <ToggleGroup
            type="single"
            value={prefs.captionSize}
            disabled={!prefs.captions}
            accessibilityLabel={t('web.conference.captionSize')}
            onValueChange={(next) => {
              const option = CAPTION_SIZE_OPTIONS.find((o) => o.value === next);
              if (option && option.value !== prefs.captionSize) {
                selectionTick();
                onChange({ captionSize: option.value });
              }
            }}
          >
            {CAPTION_SIZE_OPTIONS.map((opt) => (
              <ToggleGroupItem key={opt.value} value={opt.value} accessibilityLabel={opt.label}>
                <Text>{opt.label}</Text>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </View>

        <View className="gap-2">
          <Text className="text-base font-medium">{t('web.conference.originalVolume')}</Text>
          <View className="flex-row items-center gap-4">
            <Slider
              className="flex-1"
              value={prefs.originalVolume}
              min={0}
              max={1}
              step={0.01}
              accessibilityLabel={t('web.conference.originalVolumeAria')}
              valueText={volumePercent(prefs.originalVolume)}
              onValueChange={(originalVolume) => onChange({ originalVolume })}
            />
            <Text className="w-12 text-right text-sm text-muted-foreground">
              {volumePercent(prefs.originalVolume)}
            </Text>
          </View>
          <Text className="text-sm text-muted-foreground">
            {t('web.conference.originalVolumeHint')}
          </Text>
        </View>
      </View>
    </BottomSheet>
  );
}
