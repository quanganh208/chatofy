/**
 * Account — web's Account tab: who the account is (photo, name, email, member
 * since) on the page ground with Change photo beside it, then Security with the
 * password. The photo changes in a sheet, web's dialog; sign-out sits at the root of
 * More, behind its own confirm.
 *
 * Nothing is filled with the accent at rest. Opening Change password makes its Save
 * the screen's one action, because composing a password is then all the screen is for.
 */

import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { getMe } from '@/clients/api-client';
import { AccountAvatar } from '@/components/account/account-avatar';
import { ChangePasswordForm } from '@/components/account/change-password-form';
import { ChangePhotoSheet, type PhotoChange } from '@/components/account/change-photo-sheet';
import { SettingsGroup, SettingsRow } from '@/components/settings/settings-group';
import { SettingsLede } from '@/components/settings/settings-lede';
import { useTransientNotice } from '@/components/settings/use-transient-notice';
import { Text } from '@/components/ui/text';
import { meQueryKey, useLocale, useT } from '@/i18n/locale-provider';
import { useAuth } from '@/providers/auth-provider';
import { GhostButton } from '@/ui/components/ghost-button';
import { InlineNotice } from '@/ui/components/inline-notice';

/** The join date written out — web's `toLocaleDateString` with a long month. */
function memberSince(iso: string, locale: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString(locale, { year: 'numeric', month: 'long', day: 'numeric' });
}

export default function AccountScreen() {
  const t = useT();
  const { locale } = useLocale();
  const { session } = useAuth();
  const me = useQuery({ queryKey: meQueryKey, queryFn: getMe, enabled: session !== null });
  // The session's copy until the account answers, and if it never does.
  const user = me.data ?? session?.user ?? null;
  const [photoOpen, setPhotoOpen] = useState(false);
  const photoChanged = useTransientNotice<PhotoChange>();
  const [changing, setChanging] = useState(false);
  const [passwordChanged, setPasswordChanged] = useState(false);

  if (!user) return <View className="flex-1 bg-background" />;

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      className="flex-1 bg-background"
      contentContainerClassName="gap-8 px-4 pb-8 pt-4"
      keyboardShouldPersistTaps="handled"
    >
      <SettingsLede text={t('mobile.settings.accountDescription')} />

      {/* On the page ground, not in a box: it is who this is, not a setting. */}
      <View className="gap-4 px-1">
        <View className="flex-row items-center gap-4">
          <AccountAvatar name={user.name} email={user.email} avatarUrl={user.avatarUrl} size={64} />
          <View className="flex-1 gap-1">
            <Text className="text-lg font-semibold" numberOfLines={1} selectable>
              {user.name?.trim() || t('web.account.nameUnset')}
            </Text>
            <Text className="text-base text-muted-foreground" selectable>
              {user.email}
            </Text>
            <Text className="text-sm text-muted-foreground">
              {me.isError
                ? t('web.account.loadFailed')
                : me.data
                  ? `${t('web.account.memberSince')} ${memberSince(me.data.createdAt, locale)}`
                  : ' '}
            </Text>
          </View>
        </View>
        <GhostButton label={t('web.account.avatarChange')} onPress={() => setPhotoOpen(true)} />
        {photoChanged.notice ? (
          <InlineNotice
            message={t(
              photoChanged.notice === 'updated'
                ? 'web.settings.photoUpdated'
                : 'web.settings.photoRemoved',
            )}
          />
        ) : null}
      </View>

      <SettingsGroup title={t('web.account.security')}>
        <SettingsRow last>
          <View className="gap-4 py-2">
            <Text className="text-base font-medium">{t('common.auth.password')}</Text>
            <Text className="text-sm text-prose">{t('mobile.settings.changePasswordHint')}</Text>
            {passwordChanged ? <InlineNotice message={t('web.account.passwordChanged')} /> : null}
            {changing ? (
              <ChangePasswordForm
                onDone={() => {
                  setChanging(false);
                  setPasswordChanged(true);
                }}
                onCancel={() => setChanging(false)}
              />
            ) : (
              <GhostButton
                label={t('web.account.changePassword')}
                onPress={() => {
                  setPasswordChanged(false);
                  setChanging(true);
                }}
              />
            )}
          </View>
        </SettingsRow>
      </SettingsGroup>

      <ChangePhotoSheet
        visible={photoOpen}
        user={user}
        onClose={() => setPhotoOpen(false)}
        onChanged={(change) => {
          setPhotoOpen(false);
          photoChanged.show(change);
        }}
      />
    </ScrollView>
  );
}
