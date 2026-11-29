/**
 * A team invite, opened from its link (`chatofy://invite?token=…`) or pasted into
 * More › Team: which team, who sent it, in which role, and what joining shares — then
 * Join, the screen's one action. Every way an invite can no longer be accepted has its
 * own words, web's `/invite` page's: used, withdrawn, expired, sent to another email,
 * already a member, too many teams, a full team.
 *
 * Joining switches the workspace to the new team, so its glossaries are what the
 * reader sees next.
 */

import { ActivityIndicator, ScrollView, View } from 'react-native';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { MessageKey } from '@chatofy/i18n';
import { TEAM_LIMITS, type InvitePreviewStatus } from '@chatofy/types';
import {
  acceptTeamInvite,
  inviteRefusalStatus,
  previewTeamInvite,
} from '@/clients/teams-api-client';
import { BrandMark } from '@/components/brand/brand-mark';
import { Text } from '@/components/ui/text';
import { useT } from '@/i18n/locale-provider';
import { inviteTokenFrom } from '@/teams/invite-token';
import { teamsQueryKey, useWorkspace } from '@/teams/workspace-provider';
import { GhostButton } from '@/ui/components/ghost-button';
import { InlineNotice } from '@/ui/components/inline-notice';
import { PrimaryButton } from '@/ui/components/primary-button';

const FILL = { flex: 1 } as const;

const REFUSAL: Record<Exclude<InvitePreviewStatus, 'pending'>, MessageKey> = {
  accepted: 'web.invite.used',
  revoked: 'web.invite.revoked',
  expired: 'web.invite.expired',
  'wrong-account': 'web.invite.wrongAccount',
  'already-member': 'web.invite.alreadyMember',
  'team-cap': 'web.invite.teamCap',
  'team-full': 'web.invite.teamFull',
};

export default function InviteScreen() {
  const params = useLocalSearchParams<{ token?: string }>();
  const token = inviteTokenFrom(params.token);
  // A hidden tab stays mounted between visits: keyed by token, a second invite starts
  // fresh instead of inheriting the first one's "joined" or refusal state.
  return <Invite key={token ?? ''} token={token} />;
}

function Invite({ token }: { token: string | null }) {
  const t = useT();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { select } = useWorkspace();

  const preview = useQuery({
    queryKey: ['team-invite', token],
    queryFn: () => previewTeamInvite(token ?? ''),
    enabled: token !== null,
    retry: false,
  });

  const accept = useMutation({
    mutationFn: () => acceptTeamInvite(token ?? ''),
    onSuccess: async ({ team }) => {
      await queryClient.invalidateQueries({ queryKey: teamsQueryKey });
      select(team.id);
    },
  });

  const leave = () => router.replace('/home' as Href);
  const refused = accept.isError ? inviteRefusalStatus(accept.error) : null;
  const words = (status: InvitePreviewStatus) =>
    status === 'team-cap'
      ? t('web.invite.teamCap', { max: String(TEAM_LIMITS.MAX_TEAMS_PER_USER) })
      : status === 'pending'
        ? ''
        : t(REFUSAL[status]);

  const body = (() => {
    if (token === null) {
      return <InlineNotice tone="error" message={t('web.invite.invalid')} />;
    }
    if (preview.isPending) {
      return <ActivityIndicator className="text-muted-foreground" />;
    }
    if (preview.isError) {
      return (
        <View className="gap-4">
          <InlineNotice tone="error" message={t('web.invite.loadFailed')} />
          <GhostButton label={t('web.team.retry')} onPress={() => void preview.refetch()} />
        </View>
      );
    }
    if (accept.isSuccess) {
      return (
        <View className="gap-4">
          <Text className="text-md font-semibold">{t('web.invite.joined')}</Text>
          <PrimaryButton
            label={t('web.invite.openGlossary')}
            onPress={() => router.replace('/history/glossary' as Href)}
          />
        </View>
      );
    }
    // Each return is one state of the screen; only one is ever on it.
    const { status, teamName, role, inviterEmail } = preview.data;
    const blocked = refused ?? (status === 'pending' ? null : status);
    return (
      <View className="gap-4">
        {teamName ? <Text className="text-xl font-semibold">{teamName}</Text> : null}
        {status === 'pending' || refused ? (
          <>
            <Text className="text-base">
              {t(role === 'admin' ? 'web.invite.pendingAdmin' : 'web.invite.pendingMember')}
            </Text>
            {inviterEmail ? (
              <Text className="text-sm text-prose">
                {t(
                  role === 'admin' ? 'web.invite.invitedByAsAdmin' : 'web.invite.invitedByAsMember',
                  { email: inviterEmail },
                )}
              </Text>
            ) : null}
            <Text className="text-base text-prose">{t('web.invite.whatJoiningMeans')}</Text>
          </>
        ) : null}
        {blocked ? <InlineNotice tone="error" message={words(blocked)} /> : null}
        {accept.isError && !refused ? (
          <InlineNotice tone="error" message={t('web.team.actionFailed')} />
        ) : null}
        {blocked ? null : (
          <PrimaryButton
            label={t('web.invite.join')}
            busy={accept.isPending}
            onPress={() => accept.mutate()}
          />
        )}
      </View>
    );
  })();

  return (
    <View className="flex-1 bg-background">
      <SafeAreaView style={FILL}>
        <ScrollView contentContainerClassName="grow gap-8 px-4 pb-8 pt-8">
          <View className="items-center gap-4">
            <BrandMark size={48} />
            <Text accessibilityRole="header" className="text-lg font-semibold">
              {t('web.invite.heading')}
            </Text>
          </View>
          {body}
          <GhostButton variant="link" label={t('web.team.cancel')} onPress={leave} />
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}
