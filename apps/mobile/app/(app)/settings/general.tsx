/**
 * General — web's General tab, in its order: Appearance (the theme), Language (the
 * interface language, which Chatofy's emails use too), then the account-wide
 * preferences with Reset to defaults, and the line that says where changes go.
 * Each change applies at once, is saved to the account, and says so in the page.
 *
 * The language is a list of three named in their own language (Tiếng Việt, English,
 * 中文), as web's switcher names them. The theme is three tiles. Nothing here is
 * filled with the accent: a chosen option is drawn with an ink edge and a check.
 */

import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Check, Monitor, Moon, Sun, type LucideIcon } from 'lucide-react-native';
import { LOCALES, type Locale, type MessageKey } from '@chatofy/i18n';
import type { ThemeChoice } from '@chatofy/types';
import { PreferencesSyncNote } from '@/components/settings/preferences-sync-note';
import { SettingsGroup, SettingsRow } from '@/components/settings/settings-group';
import { SettingsLede } from '@/components/settings/settings-lede';
import { useTransientNotice } from '@/components/settings/use-transient-notice';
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

/** What a confirmation names: the setting that changed, or the whole reset. */
type Confirmed = { setting: MessageKey } | 'reset';

export default function GeneralSettingsScreen() {
  const t = useT();
  const { locale, setLocale, saveFailed: localeSaveFailed } = useLocale();
  const { loaded, preferences } = useAccountPreferences();
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetFailed, setResetFailed] = useState(false);
  const confirmed = useTransientNotice<Confirmed>();

  const reset = () => {
    setResetting(true);
    setResetFailed(false);
    resetAccountPreferences()
      .then(
        () => {
          setConfirmReset(false);
          confirmed.show('reset');
        },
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
      <SettingsLede text={t('web.settings.appearanceDescription')} />

      {/* Drawn in the language now in use, so a language change confirms in the new one.
          A language the account refused is back to the previous one, and the notice
          says so in place of the confirmation; picking again retries. */}
      {localeSaveFailed ? (
        <InlineNotice tone="error" message={t('common.preferences.saveRefused')} />
      ) : confirmed.notice ? (
        <InlineNotice
          message={
            confirmed.notice === 'reset'
              ? t('common.preferences.resetDone')
              : t('web.settings.saved', { setting: t(confirmed.notice.setting) })
          }
        />
      ) : null}

      <View className="gap-2">
        <Text
          accessibilityRole="header"
          className="px-1 text-xs font-semibold uppercase text-muted-foreground"
        >
          {t('web.settings.appearance')}
        </Text>
        <Text className="px-1 text-sm font-medium">{t('common.theme.label')}</Text>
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
                  confirmed.show({ setting: 'common.theme.label' });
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
                setLocale(code);
                confirmed.show({ setting: 'common.language.label' });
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

      {/* As on web, the reset exists only once the account's own settings are here. */}
      {loaded ? (
        <View className="gap-4">
          <SettingsGroup title={t('common.preferences.title')}>
            <SettingsRow last>
              <View className="gap-2 py-2">
                <Text className="text-base font-medium">{t('common.preferences.reset')}</Text>
                <Text className="text-sm text-prose">{t('common.preferences.resetNote')}</Text>
                <GhostButton
                  label={t('common.preferences.reset')}
                  destructive
                  onPress={() => {
                    setResetFailed(false);
                    setConfirmReset(true);
                  }}
                />
              </View>
            </SettingsRow>
          </SettingsGroup>
          <PreferencesSyncNote />
        </View>
      ) : null}

      <ConfirmSheet
        visible={confirmReset}
        title={t('web.chrome.confirmTitle', { action: t('common.preferences.reset') })}
        message={t('common.preferences.resetNote')}
        confirmLabel={t(resetting ? 'common.preferences.resetPending' : 'common.preferences.reset')}
        cancelLabel={t('web.account.changePasswordCancel')}
        disabled={resetting}
        error={resetFailed ? t('common.preferences.resetFailed') : null}
        onConfirm={reset}
        onCancel={() => setConfirmReset(false)}
      />
    </ScrollView>
  );
}
