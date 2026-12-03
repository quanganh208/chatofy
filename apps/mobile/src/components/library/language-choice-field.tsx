/**
 * A language chosen inside a sheet: a field showing the language's name that opens
 * its list in place. A second sheet over the first would stack two modals, which the
 * phone handles badly, and the list is short enough to read inline.
 */

import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Check, ChevronDown, ChevronUp } from 'lucide-react-native';
import { LANGUAGE_CODES, type LanguageCode } from '@chatofy/types';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { useT } from '@/i18n/locale-provider';
import { languageNameKey } from '@/translate/status-text';

interface LanguageChoiceFieldProps {
  label: string;
  value: LanguageCode;
  onChange: (code: LanguageCode) => void;
  disabled?: boolean;
}

export function LanguageChoiceField({
  label,
  value,
  onChange,
  disabled,
}: LanguageChoiceFieldProps) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <View className="gap-1">
      <Text className="text-sm font-medium">{label}</Text>
      <Pressable
        onPress={() => setOpen((o) => !o)}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${t(languageNameKey(value))}`}
        accessibilityState={{ expanded: open, disabled }}
        className="min-h-12 flex-row items-center justify-between rounded-md border border-input bg-card px-4 active:bg-muted"
      >
        <Text className="text-md">{t(languageNameKey(value))}</Text>
        <Icon as={open ? ChevronUp : ChevronDown} size={18} className="text-muted-foreground" />
      </Pressable>
      {open ? (
        <View className="rounded-md border border-border">
          {LANGUAGE_CODES.map((code) => (
            <Pressable
              key={code}
              onPress={() => {
                onChange(code);
                setOpen(false);
              }}
              accessibilityRole="radio"
              accessibilityState={{ checked: code === value }}
              className="min-h-12 flex-row items-center justify-between px-4 active:bg-muted"
            >
              <Text className="text-base">{t(languageNameKey(code))}</Text>
              {code === value ? <Icon as={Check} size={18} className="text-foreground" /> : null}
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}
