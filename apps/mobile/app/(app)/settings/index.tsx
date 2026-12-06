/**
 * More: who is signed in, what they have left to spend, and the way into every
 * setting — grouped and ordered as web's Settings dialog lists its tabs (Personal,
 * Workspace, Account). Sign out sits last, behind a confirm, with the app's version.
 *
 * No accent here: every row is its own way in, and the identity row is a readout that
 * opens Account — the name (else the email), the plan pill beside it and the credit
 * line under it, as web's footer identity.
 */

import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import Constants from 'expo-constants';
import {
  CreditCard,
  Languages,
  LogOut,
  Palette,
  Sparkles,
  UserRound,
  Users,
} from 'lucide-react-native';
import { creditQueryKeys } from '@/billing/use-credit-balance';
import { getCreditBalance, getMe } from '@/clients/api-client';
import { PlanPill } from '@/components/billing/plan-pill';
import { AccountAvatar } from '@/components/account/account-avatar';
import { CreditLine } from '@/components/home/credit-line';
import { MenuRow } from '@/components/settings/menu-row';
import { SettingsGroup } from '@/components/settings/settings-group';
import { Text } from '@/components/ui/text';
import { meQueryKey, useT } from '@/i18n/locale-provider';
import { useAuth } from '@/providers/auth-provider';
import { useWorkspace } from '@/teams/workspace-provider';
import { ConfirmSheet } from '@/ui/components/confirm-sheet';

const FILL = { flex: 1 } as const;

export default function MoreScreen() {
  const t = useT();
  const router = useRouter();
  const { session, signOut } = useAuth();
  const { team } = useWorkspace();
  const me = useQuery({ queryKey: meQueryKey, queryFn: getMe, enabled: session !== null });
  const user = me.data ?? session?.user ?? null;
  const balance = useQuery({ queryKey: creditQueryKeys.balance, queryFn: getCreditBalance });
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutFailed, setSignOutFailed] = useState(false);
  const go = (path: string) => router.push(`/settings/${path}` as Href);
  const version = Constants.expoConfig?.version;

  const doSignOut = () => {
    setSigningOut(true);
    setSignOutFailed(false);
    signOut()
      .then(
        () => setConfirmSignOut(false),
        () => setSignOutFailed(true),
      )
      .finally(() => setSigningOut(false));
  };

  return (
    <View className="flex-1 bg-background">
      <SafeAreaView edges={['top', 'left', 'right']} style={FILL}>
        <ScrollView contentContainerClassName="gap-8 px-4 pb-8 pt-2">
          <Text accessibilityRole="header" className="text-xl font-semibold">
            {t('web.chrome.tabMore')}
          </Text>

          {user ? (
            <View className="gap-4">
              <Pressable
                onPress={() => go('account')}
                accessibilityRole="button"
                className="flex-row items-center gap-4 rounded-lg py-2 active:bg-muted"
              >
                <AccountAvatar
                  name={user.name}
                  email={user.email}
                  avatarUrl={user.avatarUrl}
                  size={56}
                />
                <View className="flex-1 gap-1">
                  <View className="flex-row items-center gap-2">
                    <Text className="shrink text-md font-semibold" numberOfLines={1}>
                      {user.name?.trim() || user.email}
                    </Text>
                    {balance.data ? <PlanPill plan={balance.data.plan} /> : null}
                  </View>
                  {user.name?.trim() ? (
                    <Text className="text-sm text-prose" numberOfLines={1}>
                      {user.email}
                    </Text>
                  ) : null}
                </View>
              </Pressable>
              <CreditLine showPlan={false} />
            </View>
          ) : null}

          <SettingsGroup title={t('web.settings.groupPersonal')}>
            <MenuRow
              icon={Palette}
              title={t('web.settings.general')}
              description={t('web.settings.appearanceDescription')}
              onPress={() => go('general')}
            />
            <MenuRow
              icon={Languages}
              title={t('web.settings.translation')}
              description={t('mobile.settings.translationDescription')}
              onPress={() => go('translation')}
              last
            />
          </SettingsGroup>

          <SettingsGroup title={t('web.settings.groupWorkspace')}>
            <MenuRow
              icon={Users}
              title={t('web.settings.team')}
              description={t(
                team ? 'web.team.tabDescriptionTeam' : 'web.team.tabDescriptionPersonal',
              )}
              onPress={() => go('team')}
            />
            <MenuRow
              icon={Sparkles}
              title={t('web.preferences.aiContext')}
              description={t('web.preferences.aiContextDescription')}
              onPress={() => go('ai-context')}
              last
            />
          </SettingsGroup>

          <SettingsGroup title={t('web.settings.groupAccount')}>
            <MenuRow
              icon={UserRound}
              title={t('web.settings.account')}
              description={t('mobile.settings.accountDescription')}
              onPress={() => go('account')}
            />
            <MenuRow
              icon={CreditCard}
              title={t('web.settings.billing')}
              description={t('web.settings.billingDescription')}
              onPress={() => go('billing')}
              last
            />
          </SettingsGroup>

          {session ? (
            <SettingsGroup footer={t('mobile.settings.signOutHint')}>
              <MenuRow
                icon={LogOut}
                title={t('common.auth.signOut')}
                onPress={() => setConfirmSignOut(true)}
                destructive
                action
                last
              />
            </SettingsGroup>
          ) : null}

          {version ? (
            <Text className="text-center text-sm text-muted-foreground">
              {`Chatofy · ${t('mobile.settings.version', { version })}`}
            </Text>
          ) : null}
        </ScrollView>
      </SafeAreaView>

      <ConfirmSheet
        visible={confirmSignOut}
        title={t('mobile.settings.signOutPhoneTitle')}
        message={t('mobile.settings.signOutHint')}
        confirmLabel={t('common.auth.signOut')}
        cancelLabel={t('web.history.cancel')}
        busy={signingOut}
        error={signOutFailed ? t('web.settings.signOutFailed') : null}
        onConfirm={doSignOut}
        onCancel={() => setConfirmSignOut(false)}
      />
    </View>
  );
}
