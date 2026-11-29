/**
 * One team: its name and size, its members, inviting people, and the way out — web's
 * Settings › Team for a single team. What is drawn follows the reader's role: the
 * owner renames and deletes (typing the name to confirm, as on web); anyone else leaves.
 */

import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { TEAM_LIMITS, type TeamSummary } from '@chatofy/types';
import { deleteTeam, removeTeamMember, renameTeam } from '@/clients/teams-api-client';
import { listTeamMembers } from '@/clients/teams-api-client';
import { SettingsGroup } from '@/components/settings/settings-group';
import { TeamInvites } from '@/components/teams/team-invites';
import { TeamMembers } from '@/components/teams/team-members';
import { Text } from '@/components/ui/text';
import { useT } from '@/i18n/locale-provider';
import { canInvite, canLeave, canRenameOrDelete } from '@/teams/team-permissions';
import { ROLE_KEY, refusalKey } from '@/teams/team-copy';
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

function TeamDetail({ team }: { team: TeamSummary }) {
  const t = useT();
  const router = useRouter();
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

  const gone = async () => {
    if (current?.id === teamId) select(null);
    await queryClient.invalidateQueries({ queryKey: teamsQueryKey });
    setConfirm(null);
    router.back();
  };

  const rename = useMutation({
    mutationFn: () => renameTeam(teamId, { name: name.trim() }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: teamsQueryKey }),
  });
  const remove = useMutation({ mutationFn: () => deleteTeam(teamId), onSuccess: gone });
  const leave = useMutation({
    // Leaving is removing one's own membership: find this reader's member id first.
    mutationFn: async () => {
      const { members } = await listTeamMembers(teamId);
      const self = members.find((member) => member.isSelf);
      if (!self) throw new Error('Not a member');
      await removeTeamMember(teamId, self.id);
    },
    onSuccess: gone,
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
      <Text className="text-base text-prose">
        {t('web.team.headerSubline', {
          role: t(ROLE_KEY[team.role]),
          count: String(team.memberCount),
          max: String(TEAM_LIMITS.MAX_SEATS_PER_TEAM),
        })}
      </Text>

      {owner ? (
        <View className="gap-2">
          <TextField
            label={t('web.team.nameHeading')}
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

      <SettingsGroup
        title={t('web.team.dangerZone')}
        footer={owner ? t('web.team.deleteRowNote') : t('web.team.leaveRowNote')}
      >
        <View className="p-4">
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
