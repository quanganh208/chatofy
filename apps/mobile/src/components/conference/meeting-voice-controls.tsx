/**
 * The voice others hear this speaker's translation in, as web's voice chip sets
 * it: the hint, the gender and the speed. Inline here rather than behind a chip,
 * because the phone's pre-join screen is one column with room for it.
 *
 * It edits the account's voice setup — the same one the translate tab and web use —
 * writing the change into every language (`meeting-voice.ts`). The call's speaker leg
 * reads that setup at join, so a speaker sounds the same here and on `/translate`.
 * Nothing is drawn until the preferences are the account's own, so the control never
 * shows defaults and then changes its mind.
 */

import { View } from 'react-native';
import type { Translate } from '@chatofy/i18n';
import type { VoiceGender } from '@chatofy/types';
import { Text } from '@/components/ui/text';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { everyLanguageVoicePatch, shownMeetingVoice } from '@/conference/meeting-voice';
import { selectionTick } from '@/native/optional-native';
import { updateAccountPreferences, useAccountPreferences } from '@/preferences/account-preferences';
import { SPEED_PRESETS } from '@/translate/language-voice';

const GENDERS: { value: VoiceGender; labelKey: Parameters<Translate>[0] }[] = [
  { value: 'female', labelKey: 'common.conference.voiceFemale' },
  { value: 'male', labelKey: 'common.conference.voiceMale' },
];

export function MeetingVoiceControls({ t }: { t: Translate }) {
  const { preferences, hydrated } = useAccountPreferences();
  if (!hydrated) return null;
  const shown = shownMeetingVoice(preferences);

  const change = (patch: Parameters<typeof everyLanguageVoicePatch>[1]) => {
    const next = everyLanguageVoicePatch(preferences, patch);
    if (!next) return;
    selectionTick();
    updateAccountPreferences(next);
  };

  return (
    <View className="gap-2">
      <Text className="text-sm font-medium">{t('common.conference.translatedVoice')}</Text>
      <Text className="text-sm text-prose">{t('web.conference.translatedVoiceHint')}</Text>
      <ToggleGroup
        type="single"
        value={shown.gender}
        accessibilityLabel={t('common.conference.translatedVoice')}
        onValueChange={(next) => {
          const option = GENDERS.find((o) => o.value === next);
          // A gender change clears every per-language voice, so that gender's default plays.
          if (option && option.value !== shown.gender) {
            change({ gender: option.value, voice: undefined });
          }
        }}
      >
        {GENDERS.map((opt) => (
          <ToggleGroupItem key={opt.value} value={opt.value} accessibilityLabel={t(opt.labelKey)}>
            <Text>{t(opt.labelKey)}</Text>
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <Text className="pt-2 text-sm font-medium">{t('web.translate.speed')}</Text>
      <ToggleGroup
        type="single"
        value={String(shown.speed)}
        accessibilityLabel={t('web.translate.speed')}
        onValueChange={(value) => {
          const speed = SPEED_PRESETS.find((preset) => String(preset) === value);
          if (speed !== undefined && speed !== shown.speed) change({ speed });
        }}
      >
        {SPEED_PRESETS.map((preset) => (
          <ToggleGroupItem key={preset} value={String(preset)} accessibilityLabel={`${preset}×`}>
            <Text>{`${preset}×`}</Text>
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </View>
  );
}
