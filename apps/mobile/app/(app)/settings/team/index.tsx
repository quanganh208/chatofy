/**
 * Teams: the ones the reader is in, with their role and size; a way to create one;
 * and a field for an invite link received by email, since a phone opens that link in
 * the browser rather than here. With no team yet, the screen says what a team shares
 * and what it never does.
 */

import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { TEAM_LIMITS } from '@chatofy/types';
import { createTeam } from '@/clients/teams-api-client';
import { SettingsGroup } from '@/components/settings/settings-group';
import { Text } from '@/components/ui/text';
import { useT } from '@/i18n/locale-provider';
import { inviteTokenFrom } from '@/teams/invite-token';
import { ROLE_KEY, refusalKey } from '@/teams/team-copy';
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
  const { teams, teamsLoading, select } = useWorkspace();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [link, setLink] = useState('');
  const [linkInvalid, setLinkInvalid] = useState(false);
  const full = teams.length >= TEAM_LIMITS.MAX_TEAMS_PER_USER;
  const open = (teamId: string) =>
    router.push(`/settings/team/${encodeURIComponent(teamId)}` as Href);

  const create = useMutation({
    mutationFn: () => createTeam({ name: name.trim() }),
    onSuccess: async ({ team }) => {
      await queryClient.invalidateQueries({ queryKey: teamsQueryKey });
      setCreating(false);
      setName('');
      // A new team is where the reader wants to work next, as on web.
      select(team.id);
      open(team.id);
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
      {teams.length === 0 && !teamsLoading ? (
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
              message={t(refusalKey(create.error, { 409: 'web.team.createRefused' }))}
            />
          ) : null}
          <PrimaryButton
            label={t('web.team.createSubmit')}
            busy={create.isPending}
            disabled={name.trim().length === 0}
            onPress={() => create.mutate()}
          />
          <GhostButton
            label={t('web.team.cancel')}
            onPress={() => {
              setCreating(false);
              create.reset();
            }}
          />
        </View>
      ) : (
        <GhostButton
          label={t('web.team.create')}
          disabled={full || teamsLoading}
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
