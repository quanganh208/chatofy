/**
 * The voice the translation is read in: a gender for the whole conversation, then a
 * voice per language it may be spoken in (both sides of a two-way pair, else the
 * output). "Default" leaves the choice to the server.
 *
 * Gender is a segmented control, the same readout every two-way choice in the app
 * uses; voices are rows with the selected one marked.
 */

import { View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import type { LanguageCode, VoiceGender } from '@chatofy/types';
import { listVoices } from '@/clients/api-client';
import { Text } from '@/components/ui/text';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useT } from '@/i18n/locale-provider';
import { languageNameKey } from '@/translate/status-text';
import { BottomSheet } from '@/ui/components/bottom-sheet';
import { InlineNotice } from '@/ui/components/inline-notice';
import { ListRow } from '@/ui/components/list-row';

interface VoiceSheetProps {
  visible: boolean;
  onClose: () => void;
  languages: readonly LanguageCode[];
  voiceGender: VoiceGender;
  voices: Partial<Record<LanguageCode, string>>;
  onGender: (gender: VoiceGender) => void;
  onVoice: (language: LanguageCode, token: string | undefined) => void;
}

const GENDERS: VoiceGender[] = ['female', 'male'];
const GENDER_LABEL = {
  female: 'web.translate.voiceFemale',
  male: 'web.translate.voiceMale',
} as const;

export function VoiceSheet({
  visible,
  onClose,
  languages,
  voiceGender,
  voices,
  onGender,
  onVoice,
}: VoiceSheetProps) {
  const t = useT();
  return (
    <BottomSheet
      visible={visible}
      title={t('web.translate.voice')}
      closeLabel={t('web.history.cancel')}
      onClose={onClose}
    >
      <Text className="mt-2 text-sm font-medium text-muted-foreground">
        {t('web.translate.voiceGender')}
      </Text>
      <ToggleGroup
        type="single"
        value={voiceGender}
        onValueChange={(value) => {
          const next = GENDERS.find((g) => g === value);
          if (next && next !== voiceGender) onGender(next);
        }}
        accessibilityLabel={t('web.translate.voiceGender')}
      >
        {GENDERS.map((gender) => (
          <ToggleGroupItem key={gender} value={gender} accessibilityLabel={t(GENDER_LABEL[gender])}>
            <Text>{t(GENDER_LABEL[gender])}</Text>
          </ToggleGroupItem>
        ))}
      </ToggleGroup>

      {languages.map((language) => (
        <LanguageVoices
          key={language}
          language={language}
          gender={voiceGender}
          selected={voices[language]}
          onPick={(token) => onVoice(language, token)}
        />
      ))}
    </BottomSheet>
  );
}

function LanguageVoices({
  language,
  gender,
  selected,
  onPick,
}: {
  language: LanguageCode;
  gender: VoiceGender;
  selected: string | undefined;
  onPick: (token: string | undefined) => void;
}) {
  const t = useT();
  const query = useQuery({
    queryKey: ['voices', language],
    queryFn: () => listVoices(language),
    staleTime: 5 * 60_000,
  });
  const voices = (query.data?.voices ?? []).filter((voice) => voice.gender === gender);

  return (
    <View className="mt-4 gap-1">
      <Text className="text-sm font-medium text-muted-foreground" accessibilityRole="header">
        {t(languageNameKey(language))}
      </Text>
      <ListRow
        title={t('web.translate.voiceDefault')}
        selected={selected === undefined}
        onPress={() => onPick(undefined)}
      />
      {voices.map((voice) => (
        <ListRow
          key={voice.token}
          title={voice.label}
          selected={selected === voice.token}
          onPress={() => onPick(voice.token)}
        />
      ))}
      {query.isError ? (
        <InlineNotice tone="error" message={t('web.translate.voiceListFailed')} />
      ) : null}
    </View>
  );
}
