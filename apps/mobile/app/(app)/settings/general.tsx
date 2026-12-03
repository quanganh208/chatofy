/**
 * General: the interface language, the theme, and the account-wide sync of settings —
 * web's General tab. Each change applies at once and is saved to the account, so web
 * and the extension read the same choice.
 *
 * The language is a list of three named in their own language (Tiếng Việt, English,
 * 中文), as web's switcher names them. The theme is three tiles. Nothing here is
 * filled with the accent: a chosen option is drawn with an ink edge and a check.
 */

import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Check, Monitor, Moon, Sun, type LucideIcon } from 'lucide-react-native';
import { LOCALES, type Locale } from '@chatofy/i18n';
import type { ThemeChoice } from '@chatofy/types';
import { SettingsGroup } from '@/components/settings/settings-group';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { useLocale, useT } from '@/i18n/locale-provider';
import { cn } from '@/lib/utils';
import { selectionTick } from '@/native/optional-native';
import {
  resetAccountPreferences,
  updateAccountPreferences,
  useAccountPreferences,
} from '@/preferences/account-preferences';
import { ConfirmSheet } from '@/ui/components/confirm-sheet';
import { GhostButton } from '@/ui/components/ghost-button';
import { InlineNotice } from '@/ui/components/inline-notice';

const LOCALE_NAME = {
  vi: 'common.language.vietnamese',
  en: 'common.language.english',
  zh: 'common.language.chinese',
} as const satisfies Record<Locale, string>;

const THEMES: { value: ThemeChoice; icon: LucideIcon }[] = [
  { value: 'light', icon: Sun },
  { value: 'dark', icon: Moon },
  { value: 'system', icon: Monitor },
];

export default function GeneralSettingsScreen() {
  const t = useT();
  const { locale, setLocale } = useLocale();
  const { status, preferences } = useAccountPreferences();
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetFailed, setResetFailed] = useState(false);

  const reset = () => {
    setResetting(true);
    setResetFailed(false);
    resetAccountPreferences()
      .then(
        () => setConfirmReset(false),
        () => setResetFailed(true),
      )
      .finally(() => setResetting(false));
  };

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      className="flex-1 bg-background"
      contentContainerClassName="gap-8 px-4 pb-8 pt-4"
    >
      <SettingsGroup
        title={t('web.settings.interfaceLanguage')}
        footer={t('web.settings.languageNote')}
      >
        {LOCALES.map((code, index) => (
          <Pressable
            key={code}
            onPress={() => {
              if (code === locale) return;
              selectionTick();
              setLocale(code);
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

      <View className="gap-2">
        <Text
          accessibilityRole="header"
          className="px-1 text-xs font-semibold uppercase text-muted-foreground"
        >
          {t('common.theme.label')}
        </Text>
        <View className="flex-row gap-2" accessibilityRole="radiogroup">
          {THEMES.map(({ value, icon }) => {
            const chosen = preferences.theme === value;
            return (
              <Pressable
                key={value}
                onPress={() => {
                  if (chosen) return;
                  selectionTick();
                  updateAccountPreferences({ theme: value });
                }}
                accessibilityRole="radio"
                accessibilityState={{ checked: chosen }}
                accessibilityLabel={t(`common.theme.${value}`)}
                className={cn(
                  'min-h-20 flex-1 items-center justify-center gap-2 rounded-lg border px-2 py-4 active:bg-muted',
                  chosen ? 'border-2 border-foreground' : 'border-border',
                )}
              >
                <Icon as={icon} className={chosen ? 'text-foreground' : 'text-muted-foreground'} />
                <Text className={cn('text-sm', chosen ? 'font-semibold' : 'text-prose')}>
                  {t(`common.theme.${value}`)}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View className="gap-4">
        <Text
          accessibilityRole="header"
          className="px-1 text-xs font-semibold uppercase text-muted-foreground"
        >
          {t('common.preferences.title')}
        </Text>
        <Text className="px-1 text-base text-prose">{t('mobile.settings.sync.note')}</Text>
        {status === 'error' || status === 'refused' ? (
          <InlineNotice
            tone="error"
            message={t(
              status === 'error' ? 'mobile.settings.sync.error' : 'mobile.settings.sync.refused',
            )}
          />
        ) : null}
        <GhostButton
          label={t('mobile.settings.sync.reset')}
          onPress={() => {
            setResetFailed(false);
            setConfirmReset(true);
          }}
        />
      </View>

      <ConfirmSheet
        visible={confirmReset}
        title={t('mobile.settings.sync.resetTitle')}
        message={t('mobile.settings.sync.resetBody')}
        confirmLabel={t('mobile.settings.sync.reset')}
        cancelLabel={t('web.history.cancel')}
        busy={resetting}
        error={resetFailed ? t('mobile.settings.sync.resetFailed') : null}
        onConfirm={reset}
        onCancel={() => setConfirmReset(false)}
      />
    </ScrollView>
  );
}
