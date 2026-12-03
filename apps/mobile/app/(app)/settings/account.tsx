/**
 * Account: the profile photo, who the account is, and its password — web's Account
 * tab. The photo is chosen from the phone's library, cropped square and made small
 * here, then sent; removing it brings the initial back.
 *
 * Nothing is filled with the accent at rest. Opening Change password makes its Save
 * the screen's one action, because composing a password is then all the screen is for.
 */

import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiClientError } from '@chatofy/api-client';
import type { MessageKey } from '@chatofy/i18n';
import { pickAvatar } from '@/account/pick-avatar';
import { creditDate } from '@/billing/credit-amount';
import { deleteAvatar, getMe, uploadAvatar } from '@/clients/api-client';
import { AccountAvatar } from '@/components/account/account-avatar';
import { ChangePasswordForm } from '@/components/account/change-password-form';
import { SettingsGroup, SettingsRow } from '@/components/settings/settings-group';
import { Text } from '@/components/ui/text';
import { meQueryKey, useLocale, useT } from '@/i18n/locale-provider';
import { useAuth } from '@/providers/auth-provider';
import { GhostButton } from '@/ui/components/ghost-button';
import { InlineNotice } from '@/ui/components/inline-notice';

function photoFailure(err: unknown): MessageKey {
  if (err instanceof ApiClientError) {
    if (err.status === 409) return 'web.account.avatarUnavailable';
    if (err.status === 400) return 'web.account.avatarTooLarge';
  }
  return 'web.account.avatarFailed';
}

export default function AccountScreen() {
  const t = useT();
  const { locale } = useLocale();
  const queryClient = useQueryClient();
  const { session } = useAuth();
  const me = useQuery({ queryKey: meQueryKey, queryFn: getMe, enabled: session !== null });
  const user = me.data ?? session?.user ?? null;
  const [photoError, setPhotoError] = useState<MessageKey | null>(null);
  const [photoNotice, setPhotoNotice] = useState<MessageKey | null>(null);
  const [changing, setChanging] = useState(false);
  const [passwordChanged, setPasswordChanged] = useState(false);

  const photo = useMutation({
    mutationFn: async (kind: 'change' | 'remove') => {
      if (kind === 'remove') return { user: await deleteAvatar(), kind };
      const picked = await pickAvatar();
      if (picked.kind === 'cancelled') return null;
      if (picked.kind === 'unavailable') throw new PhotoError('mobile.settings.photoUnavailable');
      if (picked.kind === 'failed') throw new PhotoError('web.account.avatarFailed');
      return { user: await uploadAvatar({ image: picked.image }), kind };
    },
    onMutate: () => {
      setPhotoError(null);
      setPhotoNotice(null);
    },
    onSuccess: (result) => {
      if (!result) return;
      queryClient.setQueryData(meQueryKey, result.user);
      setPhotoNotice(
        result.kind === 'change' ? 'web.settings.photoUpdated' : 'web.settings.photoRemoved',
      );
    },
    onError: (err) => setPhotoError(err instanceof PhotoError ? err.key : photoFailure(err)),
  });

  if (!user) return <View className="flex-1 bg-background" />;

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      className="flex-1 bg-background"
      contentContainerClassName="gap-8 px-4 pb-8 pt-4"
      keyboardShouldPersistTaps="handled"
    >
      <View className="items-center gap-4">
        <AccountAvatar name={user.name} email={user.email} avatarUrl={user.avatarUrl} size={88} />
        <View className="w-full gap-2">
          <GhostButton
            label={t('web.account.avatarChange')}
            onPress={() => photo.mutate('change')}
            disabled={photo.isPending}
          />
          {user.avatarUrl ? (
            <GhostButton
              variant="link"
              label={t('web.account.avatarRemove')}
              onPress={() => photo.mutate('remove')}
              disabled={photo.isPending}
            />
          ) : null}
        </View>
        <Text className="text-center text-sm text-prose">{t('mobile.settings.avatarHint')}</Text>
        {photoError ? <InlineNotice tone="error" message={t(photoError)} /> : null}
        {photoNotice ? <InlineNotice message={t(photoNotice)} /> : null}
      </View>

      <SettingsGroup>
        <Field label={t('web.auth.name')} value={user.name?.trim() || t('web.account.nameUnset')} />
        <Field label={t('common.auth.email')} value={user.email} />
        <Field
          label={t('web.account.memberSince')}
          value={creditDate(user.createdAt, locale)}
          last
        />
      </SettingsGroup>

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
    </ScrollView>
  );
}

class PhotoError extends Error {
  constructor(readonly key: MessageKey) {
    super(key);
  }
}

function Field({ label, value, last = false }: { label: string; value: string; last?: boolean }) {
  return (
    <SettingsRow last={last}>
      <View className="min-h-12 justify-center gap-1">
        <Text className="text-sm text-muted-foreground">{label}</Text>
        <Text className="text-base" selectable>
          {value}
        </Text>
      </View>
    </SettingsRow>
  );
}
