/**
 * Inviting people: an email and — for the owner — the role, then Invite, the team
 * screen's one filled control. Below, invites still waiting, each with its expiry
 * ("Pending · expires 21 Nov", or "Expired") and Revoke, as web lists them. An invite works once and lasts seven days; to resend, withdraw
 * and invite again, as web's note says.
 */

import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Translate } from '@chatofy/i18n';
import type { InviteRole, TeamInvite, TeamSummary } from '@chatofy/types';
import { createTeamInvite, listTeamInvites, revokeTeamInvite } from '@/clients/teams-api-client';
import { Text } from '@/components/ui/text';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useLocale, useT } from '@/i18n/locale-provider';
import { canInviteAdmin } from '@/teams/team-permissions';
import { ROLE_KEY, refusalKey } from '@/teams/team-copy';
import { GhostButton } from '@/ui/components/ghost-button';
import { InlineNotice } from '@/ui/components/inline-notice';
import { PrimaryButton } from '@/ui/components/primary-button';
import { TextField } from '@/ui/components/text-field';

const invitesKey = (teamId: string) => ['teams', teamId, 'invites'] as const;

/** Web's `inviteStatus`: the expiry as day and month, or plain "pending" if unreadable. */
function inviteStatus(invite: TeamInvite, locale: string, t: Translate): string {
  if (invite.status === 'expired') return t('web.team.inviteExpired');
  const expires = Date.parse(invite.expiresAt);
  if (Number.isNaN(expires)) return t('web.team.invitePending');
  return t('web.team.invitePendingUntil', {
    date: new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }).format(expires),
  });
}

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

      {invites.isError && !invites.data ? (
        <View className="gap-2">
          <InlineNotice tone="error" message={t('web.team.loadFailed')} />
          <GhostButton label={t('web.team.retry')} onPress={() => void invites.refetch()} />
        </View>
      ) : null}
      {invites.data && invites.data.invites.length > 0 ? (
        <View className="rounded-lg border border-border">
          {invites.data.invites.map((entry, index, all) => (
            <View
              key={entry.id}
              className={
                index < all.length - 1
                  ? 'min-h-14 flex-row items-center gap-2 border-b border-border py-2 pl-4 pr-2'
                  : 'min-h-14 flex-row items-center gap-2 py-2 pl-4 pr-2'
              }
            >
              <View className="flex-1 gap-1">
                <Text className="text-base" numberOfLines={1}>
                  {entry.email}
                </Text>
                <Text className="text-sm text-muted-foreground">
                  {inviteStatus(entry, locale, t)}
                </Text>
              </View>
              <Pressable
                onPress={() => revoke.mutate(entry.id)}
                disabled={revoke.isPending}
                accessibilityRole="button"
                accessibilityLabel={`${t('web.team.inviteRevoke')}: ${entry.email}`}
                className="min-h-12 items-center justify-center rounded-md px-4 active:bg-muted"
              >
                <Text className="text-base font-medium">{t('web.team.inviteRevoke')}</Text>
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}
      {revoke.isError ? <InlineNotice tone="error" message={t('web.team.actionFailed')} /> : null}
    </View>
  );
}
