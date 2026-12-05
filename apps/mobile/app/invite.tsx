/**
 * A team invite, opened from its link (`chatofy://invite?token=…`), pasted into
 * More › Team, or held on this phone since the reader signed in for it. Web's
 * `/invite` page: which team, who sent it, in which role, and what joining shares,
 * then Join, the screen's one action.
 *
 * Every way an invite can no longer be accepted ends in an outcome with its own
 * words and at most one next step: Open glossaries when the reader is in the team,
 * Sign out when it was sent to another address. A final outcome drops the held
 * invite; a full team, the team cap or another address only parks it (the rules live
 * in `src/teams/invite-outcome.ts`).
 *
 * Joining switches the workspace to the new team, so its glossaries are what the
 * reader sees next.
 *
 * A screen of the root stack, not a tab: Expo Router turns a tab hidden with
 * `href: null` into one it redirects away from, so a hidden invite tab sent every
 * invite link to Home. Being outside the tabs, it carries its own sign-in guard,
 * which keeps the token for the trip to sign-in.
 */

import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { MessageKey } from '@chatofy/i18n';
import { ApiClientError } from '@chatofy/api-client';
import { TEAM_LIMITS } from '@chatofy/types';
import {
  acceptTeamInvite,
  inviteRefusalStatus,
  previewTeamInvite,
} from '@/clients/teams-api-client';
import { BrandMark } from '@/components/brand/brand-mark';
import { WorkspaceTile } from '@/components/teams/workspace-tile';
import { Text } from '@/components/ui/text';
import { useT } from '@/i18n/locale-provider';
import { useAuth } from '@/providers/auth-provider';
import { useSignedInGuard } from '@/auth/use-signed-in-guard';
import {
  acceptRefusalOutcome,
  heldInviteAction,
  inviteOutcome,
  type InviteOutcome,
} from '@/teams/invite-outcome';
import { inviteTokenFrom } from '@/teams/invite-token';
import {
  clearPendingInvite,
  parkPendingInvite,
  readPendingInvite,
  savePendingInvite,
} from '@/teams/pending-invite';
import { teamsQueryKey, useWorkspace } from '@/teams/workspace-provider';
import { GhostButton } from '@/ui/components/ghost-button';
import { InlineNotice } from '@/ui/components/inline-notice';
import { PrimaryButton } from '@/ui/components/primary-button';

const FILL = { flex: 1 } as const;

const OUTCOME_COPY: Record<InviteOutcome, MessageKey> = {
  accepted: 'web.invite.used',
  revoked: 'web.invite.revoked',
  expired: 'web.invite.expired',
  'wrong-account': 'web.invite.wrongAccount',
  'already-member': 'web.invite.alreadyMember',
  'team-cap': 'web.invite.teamCap',
  'team-full': 'web.invite.teamFull',
  invalid: 'web.invite.invalid',
  joined: 'web.invite.joined',
};

/** The HTTP status of a failed request, or null for one that never got an answer. */
const statusOf = (err: unknown) => (err instanceof ApiClientError ? err.status : null);

export default function InviteScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ token?: string }>();
  const signedIn = useSignedInGuard(
    typeof params.token === 'string' ? `token=${encodeURIComponent(params.token)}` : undefined,
  );
  // A link names its own token. A bare `/invite` (signing back in for an invite)
  // opens the one this phone is holding, by putting it in the address; a malformed
  // link is that link's answer and never falls back to an older invite.
  const held = signedIn && params.token === undefined ? readPendingInvite() : null;
  useEffect(() => {
    if (held) router.setParams({ token: held });
  }, [held, router]);
  if (!signedIn || held) return <View className="flex-1 bg-background" />;

  const token = inviteTokenFrom(params.token);
  // Keyed by token: a second invite opened over this one starts fresh instead of
  // inheriting the first one's "joined" or refusal state.
  return <Invite key={token ?? ''} token={token} />;
}

function Invite({ token }: { token: string | null }) {
  const t = useT();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { signOut } = useAuth();
  const { select } = useWorkspace();
  const [refusal, setRefusal] = useState<InviteOutcome | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    if (token) savePendingInvite(token);
  }, [token]);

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
    onError: (err) => setRefusal(acceptRefusalOutcome(statusOf(err), inviteRefusalStatus(err))),
  });

  const outcome = inviteOutcome({
    token,
    accepted: accept.isSuccess,
    refusal,
    previewErrorStatus: preview.isError ? statusOf(preview.error) : null,
    previewStatus: preview.data?.status ?? null,
  });

  useEffect(() => {
    const action = heldInviteAction(outcome);
    if (action === 'clear') clearPendingInvite();
    else if (action === 'park') parkPendingInvite();
  }, [outcome]);

  // Signing out leaves the held invite for the right account to sign in to.
  const switchAccount = () => {
    // Parked for this account only: the one signing in or up next may be the invitee.
    if (token) savePendingInvite(token, { unpark: true });
    setSigningOut(true);
    signOut({ keepPendingInvite: true }).catch(() => setSigningOut(false));
  };

  const body = (() => {
    if (outcome) {
      return (
        <View className="gap-4">
          <Text role="status" className="text-base">
            {t(OUTCOME_COPY[outcome], { max: String(TEAM_LIMITS.MAX_TEAMS_PER_USER) })}
          </Text>
          {outcome === 'joined' || outcome === 'already-member' ? (
            <GhostButton
              label={t('web.invite.openGlossary')}
              onPress={() => router.replace('/history/glossary' as Href)}
            />
          ) : null}
          {outcome === 'wrong-account' ? (
            <GhostButton
              label={t('common.auth.signOut')}
              disabled={signingOut}
              onPress={switchAccount}
            />
          ) : null}
        </View>
      );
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
    const { teamName, role, inviterEmail } = preview.data;
    const asAdmin = role === 'admin';
    return (
      <View className="gap-4">
        <View className="flex-row items-center gap-4">
          <WorkspaceTile name={teamName ?? ''} size="lg" />
          <Text className="flex-1 text-xl font-semibold">{teamName}</Text>
        </View>
        <Text className="text-base text-muted-foreground">
          {inviterEmail
            ? t(asAdmin ? 'web.invite.invitedByAsAdmin' : 'web.invite.invitedByAsMember', {
                email: inviterEmail,
              })
            : t(asAdmin ? 'web.invite.pendingAdmin' : 'web.invite.pendingMember')}
        </Text>
        <Text className="text-base text-prose">{t('web.invite.whatJoiningMeans')}</Text>
        {accept.isError ? <InlineNotice tone="error" message={t('web.team.actionFailed')} /> : null}
        <PrimaryButton
          label={t('web.invite.join')}
          busy={accept.isPending}
          onPress={() => accept.mutate()}
        />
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
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}
