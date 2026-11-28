/**
 * Inviting people: an email and — for the owner — the role, then Invite, the team
 * screen's one filled control. Below, invites still waiting, each with its expiry and
 * a way to withdraw it. An invite works once and lasts seven days; to resend, withdraw
 * and invite again, as web's note says.
 */

import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { X } from 'lucide-react-native';
import type { InviteRole, TeamSummary } from '@chatofy/types';
import { creditDate } from '@/billing/credit-amount';
import { createTeamInvite, listTeamInvites, revokeTeamInvite } from '@/clients/teams-api-client';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useLocale, useT } from '@/i18n/locale-provider';
import { canInviteAdmin } from '@/teams/team-permissions';
import { ROLE_KEY, refusalKey } from '@/teams/team-copy';
import { InlineNotice } from '@/ui/components/inline-notice';
import { PrimaryButton } from '@/ui/components/primary-button';
import { TextField } from '@/ui/components/text-field';

const invitesKey = (teamId: string) => ['teams', teamId, 'invites'] as const;

export function TeamInvites({ team }: { team: TeamSummary }) {
  const t = useT();
  const { locale } = useLocale();
  const queryClient = useQueryClient();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<InviteRole>('member');
  const invites = useQuery({
    queryKey: invitesKey(team.id),
    queryFn: () => listTeamInvites(team.id),
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: invitesKey(team.id) });

  const invite = useMutation({
    mutationFn: () => createTeamInvite(team.id, { email: email.trim(), role }),
    onSuccess: async () => {
      setEmail('');
      await refresh();
    },
  });
  const revoke = useMutation({
    mutationFn: (inviteId: string) => revokeTeamInvite(team.id, inviteId),
    onSuccess: refresh,
  });
  const valid = /^\S+@\S+\.\S+$/.test(email.trim());

  return (
    <View className="gap-4">
      <TextField
        label={t('web.team.inviteEmail')}
        value={email}
        onChangeText={(text) => {
          setEmail(text);
          invite.reset();
        }}
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        autoCorrect={false}
      />
      {canInviteAdmin(team.role) ? (
        <ToggleGroup
          type="single"
          value={role}
          accessibilityLabel={t('web.team.roleLabel')}
          onValueChange={(value) => {
            if (value === 'admin' || value === 'member') setRole(value);
          }}
        >
          {(['member', 'admin'] as const).map((value) => (
            <ToggleGroupItem key={value} value={value} accessibilityLabel={t(ROLE_KEY[value])}>
              <Text>{t(ROLE_KEY[value])}</Text>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      ) : null}
      {invite.isError ? (
        <InlineNotice
          tone="error"
          message={t(
            refusalKey(invite.error, {
              409: 'web.team.inviteRefused',
              403: 'web.team.inviteForbidden',
              429: 'web.team.inviteTooMany',
            }),
          )}
        />
      ) : null}
      <PrimaryButton
        label={t('web.team.inviteSubmit')}
        busy={invite.isPending}
        disabled={!valid}
        onPress={() => invite.mutate()}
      />
      <Text className="text-sm text-prose">{t('web.team.inviteNote')}</Text>

      {invites.data && invites.data.invites.length > 0 ? (
        <View className="rounded-lg border border-border">
          {invites.data.invites.map((entry, index, all) => (
            <View
              key={entry.id}
              className={
                index < all.length - 1
                  ? 'min-h-14 flex-row items-center gap-2 border-b border-border px-4 py-2'
                  : 'min-h-14 flex-row items-center gap-2 px-4 py-2'
              }
            >
              <View className="flex-1 gap-1">
                <Text className="text-base" numberOfLines={1}>
                  {entry.email}
                </Text>
                <Text className="text-sm text-prose">
                  {`${t(ROLE_KEY[entry.role])} · ${
                    entry.status === 'expired'
                      ? t('web.team.inviteExpired')
                      : t('web.team.invitePendingUntil', {
                          date: creditDate(entry.expiresAt, locale),
                        })
                  }`}
                </Text>
              </View>
              <Pressable
                onPress={() => revoke.mutate(entry.id)}
                disabled={revoke.isPending}
                accessibilityRole="button"
                accessibilityLabel={`${t('web.team.inviteRevoke')}: ${entry.email}`}
                className="h-12 w-12 items-center justify-center rounded-full active:bg-muted"
              >
                <Icon as={X} size={18} className="text-muted-foreground" />
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}
      {revoke.isError ? <InlineNotice tone="error" message={t('web.team.actionFailed')} /> : null}
    </View>
  );
}
