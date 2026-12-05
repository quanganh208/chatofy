/**
 * Teams — web's Settings › Team in the personal workspace: the teams the reader is
 * in, with their role and size, and a way to create one. With no team yet, the screen
 * says what a team shares and what it never does. A team list that failed to load
 * offers a retry; a team just left or deleted is said here, where the reader lands.
 *
 * Below, a field for an invite link received by email, which the phone has no
 * address bar to open (a phone-only addition).
 */

import { useCallback, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { TEAM_LIMITS } from '@chatofy/types';
import { createTeam } from '@/clients/teams-api-client';
import { SettingsGroup } from '@/components/settings/settings-group';
import { SettingsLede } from '@/components/settings/settings-lede';
import { useTransientNotice } from '@/components/settings/use-transient-notice';
import { Text } from '@/components/ui/text';
import { useT } from '@/i18n/locale-provider';
import { inviteTokenFrom } from '@/teams/invite-token';
import { ROLE_KEY, refusalKey } from '@/teams/team-copy';
import { teamOutcome, type TeamOutcome } from '@/teams/team-outcome-notice';
import { teamsQueryKey, useWorkspace } from '@/teams/workspace-provider';
import { GhostButton } from '@/ui/components/ghost-button';
import { InlineNotice } from '@/ui/components/inline-notice';
import { ListRow } from '@/ui/components/list-row';
import { PrimaryButton } from '@/ui/components/primary-button';
import { TextField } from '@/ui/components/text-field';

export default function TeamsScreen() {
  const t = useT();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { teams, teamsLoading, teamsFailed, retryTeams, select } = useWorkspace();
  const outcome = useTransientNotice<TeamOutcome>();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [link, setLink] = useState('');
  const [linkInvalid, setLinkInvalid] = useState(false);
  const open = (teamId: string, created = false) =>
    router.push(
      `/settings/team/${encodeURIComponent(teamId)}${created ? '?created=1' : ''}` as Href,
    );

  // A team left or deleted on its own screen is said here, once.
  const { show } = outcome;
  useFocusEffect(
    useCallback(() => {
      const taken = teamOutcome.take();
      if (taken) show(taken);
    }, [show]),
  );

  const create = useMutation({
    mutationFn: () => createTeam({ name: name.trim() }),
    onSuccess: async ({ team }) => {
      await queryClient.invalidateQueries({ queryKey: teamsQueryKey });
      setCreating(false);
      setName('');
      // A new team is where the reader wants to work next, as on web.
      select(team.id);
      open(team.id, true);
    },
  });

  const openInvite = () => {
    const token = inviteTokenFrom(link);
    if (!token) {
      setLinkInvalid(true);
      return;
    }
    setLinkInvalid(false);
    setLink('');
    router.push(`/invite?token=${encodeURIComponent(token)}` as Href);
  };

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      className="flex-1 bg-background"
      contentContainerClassName="gap-8 px-4 pb-8 pt-4"
      keyboardShouldPersistTaps="handled"
    >
      <SettingsLede text={t('web.team.tabDescriptionPersonal')} />

      {outcome.notice ? (
        <InlineNotice
          message={t(
            outcome.notice.kind === 'left' ? 'web.team.leftToast' : 'web.team.deletedToast',
            { name: outcome.notice.name },
          )}
        />
      ) : null}

      {teamsFailed && teams.length === 0 ? (
        <View className="gap-2">
          <InlineNotice tone="error" message={t('web.team.loadFailed')} />
          <GhostButton label={t('web.team.retry')} onPress={retryTeams} />
        </View>
      ) : null}

      {teams.length === 0 && !teamsLoading && !teamsFailed ? (
        <View className="gap-2">
          <Text className="text-md font-semibold">{t('web.team.none')}</Text>
          <Text className="text-base text-prose">{t('web.team.noneHint')}</Text>
        </View>
      ) : null}

      {teams.length > 0 ? (
        <View className="gap-2">
          <Text
            accessibilityRole="header"
            className="px-1 text-xs font-semibold uppercase text-muted-foreground"
          >
            {t('web.team.yourTeams')}
          </Text>
          {teams.map((team) => (
            <ListRow
              key={team.id}
              title={team.name}
              subtitle={`${t(ROLE_KEY[team.role])} · ${
                team.memberCount === 1
                  ? t('web.team.memberCountOne')
                  : t('web.team.memberCount', { count: String(team.memberCount) })
              }`}
              onPress={() => open(team.id)}
            />
          ))}
        </View>
      ) : null}

      {creating ? (
        <View className="gap-4">
          <TextField
            label={t('web.team.nameLabel')}
            value={name}
            onChangeText={setName}
            maxLength={TEAM_LIMITS.MAX_NAME_CHARS}
            autoFocus
            returnKeyType="done"
            onSubmitEditing={() => name.trim() && create.mutate()}
          />
          {create.isError ? (
            <InlineNotice
              tone="error"
              message={t(refusalKey(create.error, { 409: 'web.team.createRefused' }), {
                max: String(TEAM_LIMITS.MAX_TEAMS_PER_USER),
              })}
            />
          ) : null}
          <PrimaryButton
            label={t('web.team.createSubmit')}
            busy={create.isPending}
            disabled={name.trim().length === 0}
            onPress={() => create.mutate()}
          />
          {/* Not while Create is in flight: the request would still land and move the
              reader who cancelled into the new team. */}
          <GhostButton
            label={t('web.team.cancel')}
            disabled={create.isPending}
            onPress={() => {
              setCreating(false);
              create.reset();
            }}
          />
        </View>
      ) : (
        // Not disabled at the team cap: as on web, the refusal says why.
        <GhostButton
          label={t('web.team.create')}
          disabled={teamsLoading}
          onPress={() => setCreating(true)}
        />
      )}

      <SettingsGroup title={t('web.invite.heading')} footer={t('mobile.team.pasteInviteHint')}>
        <View className="gap-4 p-4">
          <TextField
            label={t('mobile.team.inviteLink')}
            value={link}
            onChangeText={(text) => {
              setLink(text);
              setLinkInvalid(false);
            }}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="go"
            onSubmitEditing={openInvite}
          />
          {linkInvalid ? <InlineNotice tone="error" message={t('web.invite.invalid')} /> : null}
          <GhostButton
            label={t('mobile.team.openInvite')}
            disabled={link.trim().length === 0}
            onPress={openInvite}
          />
        </View>
      </SettingsGroup>
    </ScrollView>
  );
}
