/**
 * One team, top to bottom as web's team view: which team this is (its tile, role and
 * seats), who is in it, how to add people, its name, and the acts that cannot be
 * undone, last and in the destructive colour. What is drawn follows the reader's
 * role: the owner renames and deletes (typing the name to confirm, as on web);
 * anyone else leaves. A team already gone (404) counts as done, and the list it goes
 * back to says what happened.
 */

import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiClientError } from '@chatofy/api-client';
import { TEAM_LIMITS, type TeamSummary } from '@chatofy/types';
import {
  deleteTeam,
  listTeamMembers,
  removeTeamMember,
  renameTeam,
} from '@/clients/teams-api-client';
import { SettingsGroup, SettingsRow } from '@/components/settings/settings-group';
import { SettingsLede } from '@/components/settings/settings-lede';
import { useTransientNotice } from '@/components/settings/use-transient-notice';
import { TeamInvites } from '@/components/teams/team-invites';
import { membersQueryKey, TeamMembers } from '@/components/teams/team-members';
import { WorkspaceTile } from '@/components/teams/workspace-tile';
import { Text } from '@/components/ui/text';
import { useT } from '@/i18n/locale-provider';
import { canInvite, canLeave, canRenameOrDelete } from '@/teams/team-permissions';
import { ROLE_KEY, refusalKey } from '@/teams/team-copy';
import { teamOutcome, type TeamOutcome } from '@/teams/team-outcome-notice';
import { teamsQueryKey, useWorkspace } from '@/teams/workspace-provider';
import { ConfirmSheet } from '@/ui/components/confirm-sheet';
import { GhostButton } from '@/ui/components/ghost-button';
import { InlineNotice } from '@/ui/components/inline-notice';
import { LoadState } from '@/ui/components/load-state';
import { TextField } from '@/ui/components/text-field';

export default function TeamScreen() {
  const t = useT();
  const { teamId } = useLocalSearchParams<{ teamId: string }>();
  const { teams, teamsLoading, teamsFailed, retryTeams } = useWorkspace();
  const team = teams.find((entry) => entry.id === teamId) ?? null;

  if (!team) {
    // Loaded and absent is a team left or deleted meanwhile: the header leads back.
    if (!teamsLoading && !teamsFailed) return <View className="flex-1 bg-background" />;
    return (
      <LoadState
        failed={teamsFailed}
        message={t('web.team.loadFailed')}
        retryLabel={t('web.team.retry')}
        onRetry={retryTeams}
      />
    );
  }
  // Keyed, so the name field starts from this team once it has loaded.
  return <TeamDetail key={team.id} team={team} />;
}

/** The team is already gone for this reader: what they asked for has happened. */
const isTeamGone = (err: unknown) => err instanceof ApiClientError && err.status === 404;

/** Runs a write that ends the reader's place in the team; a 404 means it already ended. */
async function orGone(write: () => Promise<unknown>): Promise<void> {
  try {
    await write();
  } catch (err) {
    if (!isTeamGone(err)) throw err;
  }
}

function TeamDetail({ team }: { team: TeamSummary }) {
  const t = useT();
  const router = useRouter();
  const { created } = useLocalSearchParams<{ created?: string }>();
  // Said once on arrival, then cleared like every other outcome on these screens.
  const createdNotice = useTransientNotice<true>();
  const { show: showCreated } = createdNotice;
  useEffect(() => {
    if (created === '1') showCreated(true);
  }, [created, showCreated]);
  const navigation = useNavigation();
  const queryClient = useQueryClient();
  const teamId = team.id;
  const { team: current, select } = useWorkspace();
  const [name, setName] = useState(team.name);
  const [confirm, setConfirm] = useState<'delete' | 'leave' | null>(null);
  const [typed, setTyped] = useState('');

  useEffect(() => {
    navigation.setOptions({ title: team.name });
  }, [navigation, team.name]);

  // The loaded members' count once there is one, the summary's until then, as on web.
  const members = useQuery({
    queryKey: membersQueryKey(teamId),
    queryFn: () => listTeamMembers(teamId),
  });
  const count = members.data?.members.length || team.memberCount;

  /** Back to the list, out of the team's workspace, with what happened (or nothing). */
  const gone = async (outcome: TeamOutcome | null) => {
    if (current?.id === teamId) select(null);
    if (outcome) teamOutcome.announce(outcome);
    await queryClient.invalidateQueries({ queryKey: teamsQueryKey });
    setConfirm(null);
    router.back();
  };

  const rename = useMutation({
    mutationFn: () => renameTeam(teamId, { name: name.trim() }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: teamsQueryKey }),
    onError: (err) => {
      if (isTeamGone(err)) void gone(null);
    },
  });
  const remove = useMutation({
    mutationFn: () => orGone(() => deleteTeam(teamId)),
    onSuccess: () => gone({ kind: 'deleted', name: team.name }),
  });
  const leave = useMutation({
    // Leaving is removing one's own membership: find this reader's member id first.
    mutationFn: () =>
      orGone(async () => {
        const { members: list } = await listTeamMembers(teamId);
        const self = list.find((member) => member.isSelf);
        if (!self) throw new Error('Not a member');
        await removeTeamMember(teamId, self.id);
      }),
    onSuccess: () => gone({ kind: 'left', name: team.name }),
  });

  const owner = canRenameOrDelete(team.role);
  const busy = remove.isPending || leave.isPending;

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      className="flex-1 bg-background"
      contentContainerClassName="gap-8 px-4 pb-8 pt-4"
      keyboardShouldPersistTaps="handled"
    >
      <SettingsLede text={t('web.team.tabDescriptionTeam')} />

      {createdNotice.notice ? (
        <InlineNotice
          message={`${t('web.team.createdToast', { name: team.name })} ${t('web.team.createdHint')}`}
        />
      ) : null}

      <View className="flex-row items-center gap-4 px-1">
        <WorkspaceTile name={team.name} size="lg" />
        <View className="flex-1 gap-1">
          <Text className="text-base font-medium">{team.name}</Text>
          <Text className="text-sm text-muted-foreground">
            {t('web.team.headerSubline', {
              role: t(ROLE_KEY[team.role]),
              count: String(count),
              max: String(TEAM_LIMITS.MAX_SEATS_PER_TEAM),
            })}
          </Text>
        </View>
      </View>

      <View className="gap-2">
        <Text
          accessibilityRole="header"
          className="px-1 text-xs font-semibold uppercase text-muted-foreground"
        >
          {t('web.team.members')}
        </Text>
        <TeamMembers team={team} />
      </View>

      {canInvite(team.role) ? (
        <View className="gap-2">
          <Text
            accessibilityRole="header"
            className="px-1 text-xs font-semibold uppercase text-muted-foreground"
          >
            {t('web.team.inviteHeading')}
          </Text>
          <TeamInvites team={team} />
        </View>
      ) : null}

      {owner ? (
        <View className="gap-2">
          <Text
            accessibilityRole="header"
            className="px-1 text-xs font-semibold uppercase text-muted-foreground"
          >
            {t('web.team.nameHeading')}
          </Text>
          <TextField
            label={t('web.team.rename')}
            value={name}
            onChangeText={(text) => {
              setName(text);
              rename.reset();
            }}
            maxLength={TEAM_LIMITS.MAX_NAME_CHARS}
          />
          {rename.isError ? (
            <InlineNotice tone="error" message={t(refusalKey(rename.error))} />
          ) : null}
          <GhostButton
            label={t('web.team.renameSubmit')}
            disabled={name.trim().length === 0 || name.trim() === team.name || rename.isPending}
            onPress={() => rename.mutate()}
          />
        </View>
      ) : null}

      <SettingsGroup title={t('web.team.dangerZone')}>
        <SettingsRow last>
          <View className="gap-2 py-2">
            <Text className="text-base font-medium">
              {t(owner ? 'web.team.deleteRowLabel' : 'web.team.leaveRowLabel')}
            </Text>
            <Text className="text-sm text-prose">
              {t(owner ? 'web.team.deleteRowNote' : 'web.team.leaveRowNote')}
            </Text>
            {owner ? (
              <GhostButton
                destructive
                label={t('web.team.delete')}
                onPress={() => {
                  setTyped('');
                  remove.reset();
                  setConfirm('delete');
                }}
              />
            ) : canLeave(team.role) ? (
              <GhostButton
                destructive
                label={t('web.team.leave')}
                onPress={() => {
                  leave.reset();
                  setConfirm('leave');
                }}
              />
            ) : null}
          </View>
        </SettingsRow>
      </SettingsGroup>

      <ConfirmSheet
        visible={confirm === 'leave'}
        title={t('web.team.leaveConfirmTitle', { name: team.name })}
        message={t('web.team.leaveConfirmBody')}
        confirmLabel={t('web.team.leave')}
        cancelLabel={t('web.team.cancel')}
        busy={busy}
        error={leave.isError ? t(refusalKey(leave.error)) : null}
        onConfirm={() => leave.mutate()}
        onCancel={() => setConfirm(null)}
      />
      <ConfirmSheet
        visible={confirm === 'delete'}
        title={t('web.team.deleteConfirmTitle', { name: team.name })}
        message={t('web.team.deleteConfirmBody')}
        confirmLabel={t('web.team.delete')}
        cancelLabel={t('web.team.cancel')}
        busy={busy}
        disabled={typed.trim() !== team.name}
        error={remove.isError ? t(refusalKey(remove.error)) : null}
        onConfirm={() => remove.mutate()}
        onCancel={() => setConfirm(null)}
      >
        <TextField
          label={t('web.team.nameLabel')}
          value={typed}
          onChangeText={setTyped}
          autoCapitalize="none"
          autoCorrect={false}
        />
      </ConfirmSheet>
    </ScrollView>
  );
}
