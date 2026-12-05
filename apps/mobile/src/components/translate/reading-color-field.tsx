/**
 * One reading colour, chosen as web's colour field chooses it: Default, the presets as
 * swatches (each named for a screen reader, since a swatch says nothing), and a custom
 * hex. A custom colour is measured, never refused: the contrast against the ground is
 * said under the field, and so is a colour that would be hard to read in the theme
 * that is not on screen, because a hex applies in both.
 *
 * The phone has no system colour picker, so the custom colour is its hex field alone.
 */

import { useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { Ban, Palette } from 'lucide-react-native';
import type { ColorScheme } from '@chatofy/ui';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { useT } from '@/i18n/locale-provider';
import { cn } from '@/lib/utils';
import { isHexColor, type HexColor } from '@/translate/color-contrast';
import { READABLE_CONTRAST, type InkContrast } from '@/translate/reading-appearance';
import { TextField } from '@/ui/components/text-field';
import type { ColorPair } from '@/ui/theme-reading-palette';

function Swatch({
  label,
  pressed,
  color,
  onPress,
  children,
}: {
  label: string;
  pressed: boolean;
  color?: string;
  onPress: () => void;
  children?: ReactNode;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ checked: pressed }}
      className="h-12 w-12 items-center justify-center"
    >
      <View
        className={cn(
          'h-9 w-9 items-center justify-center rounded-full border',
          pressed ? 'border-2 border-foreground' : 'border-border',
        )}
        style={color ? { backgroundColor: color } : undefined}
      >
        {children}
      </View>
    </Pressable>
  );
}

interface ReadingColorFieldProps<P extends string> {
  label: string;
  value: 'default' | P | HexColor;
  presets: Readonly<Record<P, ColorPair>>;
  presetLabel: (preset: P) => string;
  /** How readable this ink is. Absent for a ground, which is measured by its inks. */
  contrast?: InkContrast;
  scheme: ColorScheme;
  onChange: (value: 'default' | P | HexColor) => void;
}

export function ReadingColorField<P extends string>({
  label,
  value,
  presets,
  presetLabel,
  contrast,
  scheme,
  onChange,
}: ReadingColorFieldProps<P>) {
  const t = useT();
  const custom = isHexColor(value);
  const [customOpen, setCustomOpen] = useState(custom);
  const [draft, setDraft] = useState<string>(custom ? value : '');
  // A value changed from outside (a reset) is what the field shows.
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    if (isHexColor(value)) setDraft(value);
    else setCustomOpen(false);
  }

  const ratio = contrast ? contrast.ratio.toFixed(1) : null;
  const low = contrast !== undefined && contrast.ratio < READABLE_CONTRAST;

  return (
    <View className="gap-2" accessibilityRole="radiogroup" accessibilityLabel={label}>
      <Text className="font-medium">{label}</Text>
      <View className="flex-row flex-wrap items-center">
        <Swatch
          label={t('web.translate.colorDefault')}
          pressed={value === 'default'}
          onPress={() => {
            setCustomOpen(false);
            onChange('default');
          }}
        >
          <Icon as={Ban} size={14} className="text-muted-foreground" />
        </Swatch>
        {(Object.keys(presets) as P[]).map((preset) => (
          <Swatch
            key={preset}
            label={presetLabel(preset)}
            pressed={value === preset}
            color={presets[preset][scheme]}
            onPress={() => {
              setCustomOpen(false);
              onChange(preset);
            }}
          />
        ))}
        <Swatch
          label={t('web.translate.colorCustom')}
          pressed={custom || customOpen}
          {...(custom ? { color: value } : {})}
          onPress={() => {
            setCustomOpen(true);
            if (isHexColor(draft)) onChange(draft.toLowerCase() as HexColor);
          }}
        >
          {custom ? null : <Icon as={Palette} size={14} className="text-muted-foreground" />}
        </Swatch>
      </View>

      {custom || customOpen ? (
        <TextField
          label={t('web.translate.colorHex')}
          placeholder="#RRGGBB"
          value={draft}
          maxLength={7}
          autoCapitalize="none"
          autoCorrect={false}
          onChangeText={(next) => {
            setDraft(next);
            if (isHexColor(next)) onChange(next.toLowerCase() as HexColor);
          }}
        />
      ) : null}

      {ratio === null ? null : (
        <Text
          className={cn('text-sm', low ? 'text-live' : 'text-muted-foreground')}
          {...(low || contrast?.failsInOtherScheme
            ? { accessibilityLiveRegion: 'polite' as const }
            : {})}
        >
          {low
            ? t('web.translate.contrastLow', { ratio })
            : t('web.translate.contrastRatio', { ratio })}
          {!low && contrast?.failsInOtherScheme
            ? ` ${t(scheme === 'light' ? 'web.translate.contrastOtherDark' : 'web.translate.contrastOtherLight')}`
            : ''}
        </Text>
      )}
    </View>
  );
}
