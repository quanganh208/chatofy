/**
 * Settings › Translation › Display — web's `DisplaySettingsPanel`, in its two named
 * runs: Transcript (order, free scroll, speaker labels) and Presentation
 * (translation only, display mode, layout, text size).
 *
 * A control that does not apply is absent, not disabled, as on web: the layout only
 * orients two panes, so it is gone under List, and both mode and layout are gone
 * under Translation only. Their stored values survive. Nothing here reaches a
 * session, so nothing is locked while a conversation runs. No accent.
 */

import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { Minus, Plus } from 'lucide-react-native';
import type { MessageKey } from '@chatofy/i18n';
import { Icon } from '@/components/ui/icon';
import { Switch } from '@/components/ui/switch';
import { Text } from '@/components/ui/text';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useT } from '@/i18n/locale-provider';
import { TEXT_SIZE_STEPS, type DisplaySettings } from '@/preferences/reading-display-preferences';
import { SettingsGroup, SettingsRow } from './settings-group';

/** What a confirmation calls each display setting — web's `DISPLAY_LABEL`. */
export const DISPLAY_LABEL: Record<keyof DisplaySettings, MessageKey> = {
  speakerLabels: 'web.translate.speakerLabels',
  translationOnly: 'web.translate.translationOnly',
  freeScroll: 'web.translate.freeScroll',
  transcriptOrder: 'web.translate.transcriptOrder',
  displayMode: 'web.translate.displayMode',
  paneLayout: 'web.translate.paneLayout',
  textSize: 'web.translate.textSize',
};

interface DisplayDefaultsGroupProps {
  settings: DisplaySettings;
  onChange: (change: Partial<DisplaySettings>) => void;
}

export function DisplayDefaultsGroup({ settings, onChange }: DisplayDefaultsGroupProps) {
  const t = useT();
  const showMode = !settings.translationOnly;
  const showLayout = showMode && settings.displayMode === 'split';

  return (
    <SettingsGroup title={t('web.settings.groupDisplay')}>
      <SettingsRow>
        <View className="gap-4 py-2">
          <RunTitle>{t('web.translate.displayGroupTranscript')}</RunTitle>
          <Segmented
            label={t('web.translate.transcriptOrder')}
            value={settings.transcriptOrder}
            options={[
              { value: 'oldest-first', label: t('web.translate.transcriptOrderOldest') },
              { value: 'newest-first', label: t('web.translate.transcriptOrderNewest') },
            ]}
            onChange={(transcriptOrder) => onChange({ transcriptOrder })}
          />
          <Switch
            label={t('web.translate.freeScroll')}
            value={settings.freeScroll}
            onValueChange={(freeScroll) => onChange({ freeScroll })}
          />
          <Switch
            label={t('web.translate.speakerLabels')}
            value={settings.speakerLabels}
            onValueChange={(speakerLabels) => onChange({ speakerLabels })}
          />
        </View>
      </SettingsRow>
      <SettingsRow last>
        <View className="gap-4 py-2">
          <RunTitle>{t('web.translate.displayGroupPresentation')}</RunTitle>
          <Switch
            label={t('web.translate.translationOnly')}
            value={settings.translationOnly}
            onValueChange={(translationOnly) => onChange({ translationOnly })}
          />
          {showMode ? (
            <Segmented
              label={t('web.translate.displayMode')}
              value={settings.displayMode}
              options={[
                { value: 'split', label: t('web.translate.displayModeSplit') },
                { value: 'list', label: t('web.translate.displayModeList') },
              ]}
              onChange={(displayMode) => onChange({ displayMode })}
            />
          ) : null}
          {showLayout ? (
            <Segmented
              label={t('web.translate.paneLayout')}
              value={settings.paneLayout}
              options={[
                { value: 'row', label: t('web.translate.paneLayoutRow') },
                { value: 'column', label: t('web.translate.paneLayoutColumn') },
              ]}
              onChange={(paneLayout) => onChange({ paneLayout })}
            />
          ) : null}
          <TextSizeStepper
            label={t('web.translate.textSize')}
            value={settings.textSize}
            onChange={(textSize) => onChange({ textSize })}
          />
        </View>
      </SettingsRow>
    </SettingsGroup>
  );
}

/** A run's name: a small muted label, not a heading, as web names its two runs. */
function RunTitle({ children }: { children: ReactNode }) {
  return <Text className="text-sm font-medium text-muted-foreground">{children}</Text>;
}

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <View className="gap-2">
      <Text className="text-base">{label}</Text>
      <ToggleGroup
        type="single"
        value={value}
        onValueChange={(next) => {
          const picked = options.find((option) => option.value === next);
          if (picked && picked.value !== value) onChange(picked.value);
        }}
        accessibilityLabel={label}
      >
        {options.map((option) => (
          <ToggleGroupItem
            key={option.value}
            value={option.value}
            accessibilityLabel={option.label}
          >
            <Text>{option.label}</Text>
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </View>
  );
}

/**
 * The ten reading sizes as a stepper: a smaller and a larger step around the number,
 * the numbers web prints under its slider.
 */
function TextSizeStepper({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  const step = (by: number) => {
    const next = Math.min(TEXT_SIZE_STEPS, Math.max(1, value + by));
    if (next !== value) onChange(next);
  };
  return (
    <View
      className="min-h-12 flex-row items-center gap-4"
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ min: 1, max: TEXT_SIZE_STEPS, now: value }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(event) => step(event.nativeEvent.actionName === 'increment' ? 1 : -1)}
    >
      <Text className="flex-1 text-base">{label}</Text>
      <StepButton icon={Minus} disabled={value <= 1} onPress={() => step(-1)} />
      <Text className="w-8 text-center text-base font-semibold">{value}</Text>
      <StepButton icon={Plus} disabled={value >= TEXT_SIZE_STEPS} onPress={() => step(1)} />
    </View>
  );
}

function StepButton({
  icon,
  disabled,
  onPress,
}: {
  icon: typeof Minus;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      importantForAccessibility="no"
      className="h-12 w-12 items-center justify-center rounded-md border border-border active:bg-muted"
    >
      <Icon
        as={icon}
        size={18}
        className={disabled ? 'text-muted-foreground' : 'text-foreground'}
      />
    </Pressable>
  );
}
