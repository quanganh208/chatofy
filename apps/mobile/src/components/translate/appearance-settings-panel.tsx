/**
 * How the transcript is drawn, web's appearance panel in its order: the four inks,
 * the background and its opacity (only once there is one), the font, the line
 * spacing, the translation's weight, the alignment, whether turns show their time,
 * and a reset. Shared by the page and the captions, which have their own appearance.
 */

import { View } from 'react-native';
import type { MessageKey } from '@chatofy/i18n';
import type { ColorScheme } from '@chatofy/ui';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { Text } from '@/components/ui/text';
import { useT } from '@/i18n/locale-provider';
import {
  INK_SLOTS,
  OPACITY_STEP,
  READING_ALIGNS,
  READING_FONTS,
  READING_LEADINGS,
  READING_WEIGHTS,
  inkContrast,
  type InkSlot,
  type ReadingAppearance,
  type ReadingFont,
  type ReadingLeading,
  type ReadingWeight,
} from '@/translate/reading-appearance';
import { GhostButton } from '@/ui/components/ghost-button';
import { GROUND_PRESETS, INK_PRESETS } from '@/ui/theme-reading-palette';
import { ReadingColorField } from './reading-color-field';
import { SettingsSegment } from './settings-segment';

const INK_LABEL: Record<InkSlot, MessageKey> = {
  targetColor: 'web.translate.colorTarget',
  sourceColor: 'web.translate.colorSource',
  speakerColor: 'web.translate.colorSpeaker',
  timeColor: 'web.translate.colorTime',
};
const FONT_LABEL: Record<ReadingFont, MessageKey> = {
  sans: 'web.translate.fontSans',
  serif: 'web.translate.fontSerif',
  mono: 'web.translate.fontMono',
  legible: 'web.translate.fontLegible',
};
const LEADING_LABEL: Record<ReadingLeading, MessageKey> = {
  compact: 'web.translate.lineHeightCompact',
  normal: 'web.translate.lineHeightNormal',
  relaxed: 'web.translate.lineHeightRelaxed',
};
const WEIGHT_LABEL: Record<ReadingWeight, MessageKey> = {
  regular: 'web.translate.targetWeightRegular',
  medium: 'web.translate.targetWeightMedium',
  semibold: 'web.translate.targetWeightSemibold',
  bold: 'web.translate.targetWeightBold',
};

interface AppearanceSettingsPanelProps {
  appearance: ReadingAppearance;
  scheme: ColorScheme;
  onChange: (patch: Partial<ReadingAppearance>) => void;
  onReset: () => void;
}

export function AppearanceSettingsPanel({
  appearance,
  scheme,
  onChange,
  onReset,
}: AppearanceSettingsPanelProps) {
  const t = useT();
  const presetLabel = (preset: string) => t(`web.translate.colorPreset.${preset}` as MessageKey);

  return (
    <View className="gap-6">
      {INK_SLOTS.map((slot) => (
        <ReadingColorField
          key={slot}
          label={t(INK_LABEL[slot])}
          value={appearance[slot]}
          presets={INK_PRESETS}
          presetLabel={presetLabel}
          contrast={inkContrast(appearance, slot, scheme)}
          scheme={scheme}
          onChange={(value) => onChange({ [slot]: value })}
        />
      ))}

      <ReadingColorField
        label={t('web.translate.background')}
        value={appearance.background}
        presets={GROUND_PRESETS}
        presetLabel={presetLabel}
        scheme={scheme}
        onChange={(background) => onChange({ background })}
      />
      {appearance.background === 'default' ? null : (
        <View className="gap-1">
          <View className="flex-row items-center justify-between">
            <Text className="font-medium">{t('web.translate.backgroundOpacity')}</Text>
            <Text className="text-sm text-muted-foreground">{`${appearance.backgroundOpacity}%`}</Text>
          </View>
          <Slider
            stepped
            value={appearance.backgroundOpacity}
            min={0}
            max={100}
            step={OPACITY_STEP}
            accessibilityLabel={t('web.translate.backgroundOpacity')}
            valueText={`${appearance.backgroundOpacity}%`}
            onValueChange={(backgroundOpacity) => onChange({ backgroundOpacity })}
          />
        </View>
      )}

      <SettingsSegment
        label={t('web.translate.font')}
        value={appearance.font}
        options={READING_FONTS.map((font) => ({ value: font, label: t(FONT_LABEL[font]) }))}
        onChange={(font) => onChange({ font })}
      />
      <SettingsSegment
        label={t('web.translate.lineHeight')}
        value={appearance.lineHeight}
        options={READING_LEADINGS.map((lineHeight) => ({
          value: lineHeight,
          label: t(LEADING_LABEL[lineHeight]),
        }))}
        onChange={(lineHeight) => onChange({ lineHeight })}
      />
      <SettingsSegment
        label={t('web.translate.targetWeight')}
        value={appearance.targetWeight}
        options={READING_WEIGHTS.map((targetWeight) => ({
          value: targetWeight,
          label: t(WEIGHT_LABEL[targetWeight]),
        }))}
        onChange={(targetWeight) => onChange({ targetWeight })}
      />
      <SettingsSegment
        label={t('web.translate.align')}
        value={appearance.align}
        options={READING_ALIGNS.map((align) => ({
          value: align,
          label: t(align === 'start' ? 'web.translate.alignStart' : 'web.translate.alignCenter'),
        }))}
        onChange={(align) => onChange({ align })}
      />
      <Switch
        value={appearance.showTime}
        onValueChange={(showTime) => onChange({ showTime })}
        label={t('web.translate.showTime')}
      />

      <GhostButton variant="outline" label={t('web.translate.appearanceReset')} onPress={onReset} />
    </View>
  );
}
