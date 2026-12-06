/**
 * How one language is spoken, in web's voice panel order: read aloud, then — only
 * while it is on — which voices to list (All, Female, Male), the voice, the speed,
 * and the volume.
 *
 * Everything but volume is sent when the conversation starts, so it locks while one
 * runs, and the switch says why. Volume is the phone's own and moves the conversation
 * as it is dragged. Speed is absent, not disabled, when this language's engine has no
 * rate: the stored rate is kept and still sent.
 */

import { useState } from 'react';
import { View } from 'react-native';
import { type LanguageCode, type VoiceGender } from '@chatofy/types';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { Text } from '@/components/ui/text';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useT } from '@/i18n/locale-provider';
import { SPEED_PRESETS, type LanguageVoiceSetup } from '@/translate/language-voice';
import { useVoiceCatalog } from '@/translate/use-voice-catalog';
import { ListRow } from '@/ui/components/list-row';

type VoiceScope = 'all' | VoiceGender;
const SCOPES: VoiceScope[] = ['all', 'female', 'male'];
const GENDERS: VoiceGender[] = ['female', 'male'];
const SCOPE_LABEL = {
  all: 'web.translate.voiceAll',
  female: 'web.translate.voiceFemale',
  male: 'web.translate.voiceMale',
} as const;

interface LanguageVoicePanelProps {
  language: LanguageCode;
  setup: LanguageVoiceSetup;
  running: boolean;
  onChange: (patch: Partial<LanguageVoiceSetup>) => void;
  /** Pushes a dragged volume to the speaker now, before the preference is saved. */
  onVolume: (volume: number) => void;
}

export function LanguageVoicePanel({
  language,
  setup,
  running,
  onChange,
  onVolume,
}: LanguageVoicePanelProps) {
  const t = useT();
  const catalog = useVoiceCatalog(language, setup.speak);
  const [scope, setScope] = useState<VoiceScope>('all');
  const voices = catalog.data?.voices ?? [];
  const speedApplies = catalog.data?.speedAdjustable !== false;
  const genderLabel = (gender: VoiceGender) => t(SCOPE_LABEL[gender]);

  // Rows are pressable only at rest; a locked row is still read, never hidden.
  const pick = (patch: Partial<LanguageVoiceSetup>) =>
    running ? undefined : () => onChange(patch);

  return (
    <View className="gap-4">
      <Switch
        value={setup.speak}
        onValueChange={(speak) => onChange({ speak })}
        label={t('web.translate.speakTranslation')}
        disabled={running}
        {...(running ? { description: t('web.translate.speakLocked') } : {})}
      />

      {setup.speak ? (
        <>
          <ToggleGroup
            type="single"
            value={scope}
            disabled={running}
            onValueChange={(value) => {
              const next = SCOPES.find((option) => option === value);
              if (!next || next === scope) return;
              setScope(next);
              // Narrowing to the other gender makes that gender's default the voice.
              if (next !== 'all' && next !== setup.gender) {
                onChange({ gender: next, voice: undefined });
              }
            }}
            accessibilityLabel={t('web.translate.voiceGender')}
          >
            {SCOPES.map((option) => (
              <ToggleGroupItem
                key={option}
                value={option}
                accessibilityLabel={t(SCOPE_LABEL[option])}
              >
                <Text>{t(SCOPE_LABEL[option])}</Text>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>

          <View className="gap-1">
            <Text className="text-sm font-medium text-muted-foreground" accessibilityRole="header">
              {t('web.translate.voice')}
            </Text>
            {catalog.isError ? (
              <Text className="text-sm text-muted-foreground">
                {t('web.translate.voiceListFailed')}
              </Text>
            ) : (
              (scope === 'all' ? GENDERS : [scope]).map((gender) => (
                <View key={gender}>
                  <ListRow
                    title={
                      scope === 'all'
                        ? `${t('web.translate.voiceDefault')} · ${genderLabel(gender)}`
                        : t('web.translate.voiceDefault')
                    }
                    selected={setup.voice === undefined && setup.gender === gender}
                    onPress={pick({ gender, voice: undefined })}
                  />
                  {voices
                    .filter((voice) => voice.gender === gender)
                    .map((voice) => (
                      <ListRow
                        key={voice.token}
                        title={voice.label}
                        selected={setup.voice === voice.token}
                        onPress={pick({ gender: voice.gender, voice: voice.token })}
                      />
                    ))}
                </View>
              ))
            )}
          </View>

          {speedApplies ? (
            <View className="gap-2">
              <Text className="text-sm font-medium text-muted-foreground">
                {t('web.translate.speed')}
              </Text>
              <ToggleGroup
                type="single"
                value={String(setup.speed)}
                disabled={running}
                onValueChange={(value) => {
                  const next = SPEED_PRESETS.find((preset) => String(preset) === value);
                  if (next !== undefined && next !== setup.speed) onChange({ speed: next });
                }}
                accessibilityLabel={t('web.translate.speed')}
              >
                {SPEED_PRESETS.map((preset) => (
                  <ToggleGroupItem
                    key={preset}
                    value={String(preset)}
                    accessibilityLabel={`${preset}×`}
                  >
                    <Text>{`${preset}×`}</Text>
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </View>
          ) : null}

          <View className="gap-1">
            <View className="flex-row items-center justify-between">
              <Text className="text-sm font-medium text-muted-foreground">
                {t('web.translate.volume')}
              </Text>
              <Text className="text-sm text-muted-foreground">{`${Math.round(setup.volume * 100)}%`}</Text>
            </View>
            <Slider
              value={setup.volume}
              min={0}
              max={1}
              step={0.05}
              accessibilityLabel={t('web.translate.volumeAria')}
              valueText={`${Math.round(setup.volume * 100)}%`}
              onValueChange={(volume) => {
                onVolume(volume);
                onChange({ volume });
              }}
            />
          </View>
        </>
      ) : null}
    </View>
  );
}
