/**
 * The language this person speaks in the call (vi / en / zh), as a segmented control.
 *
 * The native hook reads `sourceLanguage` only at `join()` and wires the translate
 * direction from it, so there is no mid-call setter: once a join is in flight the call
 * view passes `locked`, the control becomes a readout, and a hint says why.
 *
 * No accent: the chosen segment is raised, not filled. The screen's accent is its
 * one action (Create in the lobby, Leave in the call).
 */

import { View } from 'react-native';
import type { Translate } from '@chatofy/i18n';
import type { LanguageCode } from '@chatofy/types/domain';
import { Text } from '@/components/ui/text';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { selectionTick } from '@/native/optional-native';

export type SourceLanguage = LanguageCode;

interface LanguagePickerProps {
  t: Translate;
  value: SourceLanguage;
  onChange: (lang: SourceLanguage) => void;
  /** When true the selection is fixed (a join is in flight / in-call); readout only. */
  locked: boolean;
}

const OPTIONS: { value: SourceLanguage; labelKey: Parameters<Translate>[0] }[] = [
  { value: 'vi', labelKey: 'common.languageName.vi' },
  { value: 'en', labelKey: 'common.languageName.en' },
  { value: 'zh', labelKey: 'common.languageName.zh' },
];

export function LanguagePicker({ t, value, onChange, locked }: LanguagePickerProps) {
  return (
    <View className="gap-2">
      <Text className="text-sm font-medium">{t('common.conference.sourceLanguage')}</Text>
      <ToggleGroup
        type="single"
        value={value}
        disabled={locked}
        accessibilityLabel={t('common.conference.sourceLanguage')}
        onValueChange={(next) => {
          const option = OPTIONS.find((o) => o.value === next);
          if (!locked && option && option.value !== value) {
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
      {locked ? (
        <Text className="text-sm text-muted-foreground">
          {t('mobile.conference.sourceLanguageLocked')}
        </Text>
      ) : null}
    </View>
  );
}
