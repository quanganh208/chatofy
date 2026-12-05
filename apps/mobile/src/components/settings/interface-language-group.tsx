/**
 * Settings › General › Language: the interface language, which Chatofy's emails use
 * too, as a list of three named in their own language (Tiếng Việt, English, 中文), as
 * web's switcher names them. The chosen one is drawn with a check, never the accent.
 *
 * A pick applies at once; `onPicked` confirms it, and `onRefused` follows when the
 * account refused it and the previous language is back. Picking again retries.
 */

import { Pressable, View } from 'react-native';
import { Check } from 'lucide-react-native';
import { LOCALES, type Locale } from '@chatofy/i18n';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { useLocale, useT } from '@/i18n/locale-provider';
import { cn } from '@/lib/utils';
import { selectionTick } from '@/native/optional-native';
import { SettingsGroup } from './settings-group';

const LOCALE_NAME = {
  vi: 'common.language.vietnamese',
  en: 'common.language.english',
  zh: 'common.language.chinese',
} as const satisfies Record<Locale, string>;

interface InterfaceLanguageGroupProps {
  onPicked: () => void;
  onRefused: () => void;
}

export function InterfaceLanguageGroup({ onPicked, onRefused }: InterfaceLanguageGroupProps) {
  const t = useT();
  const { locale, setLocale } = useLocale();

  return (
    <View className="gap-2">
      <Text
        accessibilityRole="header"
        className="px-1 text-xs font-semibold uppercase text-muted-foreground"
      >
        {t('common.language.label')}
      </Text>
      <Text className="px-1 text-sm font-medium">{t('web.settings.interfaceLanguage')}</Text>
      <SettingsGroup footer={t('web.settings.languageNote')}>
        {LOCALES.map((code, index) => (
          <Pressable
            key={code}
            onPress={() => {
              if (code === locale) return;
              selectionTick();
              onPicked();
              void setLocale(code).then((saved) => {
                if (!saved) onRefused();
              });
            }}
            accessibilityRole="radio"
            accessibilityState={{ checked: code === locale }}
            className={cn(
              'min-h-14 flex-row items-center justify-between px-4 active:bg-muted',
              index < LOCALES.length - 1 && 'border-b border-border',
            )}
          >
            {/* Each name is in its own language, so a reader lost in the wrong
                interface still finds theirs. */}
            <Text className="text-base">{t(LOCALE_NAME[code])}</Text>
            {code === locale ? <Icon as={Check} className="text-foreground" /> : null}
          </Pressable>
        ))}
      </SettingsGroup>
    </View>
  );
}
