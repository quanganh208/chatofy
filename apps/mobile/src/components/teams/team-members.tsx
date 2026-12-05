/**
 * A team's members, as web's rows: each with their photo, name (else their email, else
 * "Unnamed member"), the email under a name when the reader may see it, and their
 * role; the reader's own row reads "Name (You)". A member the
 * reader may act on opens a sheet — the owner changes admin/member roles, and the
 * owner or an admin removes, behind a confirm — by the table in `team-permissions.ts`.
 */

import { useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { TeamMemberEntry, TeamSummary } from '@chatofy/types';
import {
  changeTeamMemberRole,
  listTeamMembers,
  removeTeamMember,
} from '@/clients/teams-api-client';
import { AccountAvatar } from '@/components/account/account-avatar';
import { Text } from '@/components/ui/text';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useT } from '@/i18n/locale-provider';
import { cn } from '@/lib/utils';
import { canChangeRoles, canRemove } from '@/teams/team-permissions';
import { ROLE_KEY, refusalKey } from '@/teams/team-copy';
import { teamsQueryKey } from '@/teams/workspace-provider';
import { BottomSheet } from '@/ui/components/bottom-sheet';
import { ConfirmSheet } from '@/ui/components/confirm-sheet';
import { GhostButton } from '@/ui/components/ghost-button';
import { InlineNotice } from '@/ui/components/inline-notice';
import { useSheetHandoff } from '@/ui/components/use-sheet-handoff';

export const membersQueryKey = (teamId: string) => ['teams', teamId, 'members'] as const;

export function TeamMembers({ team }: { team: TeamSummary }) {
  const t = useT();
  const queryClient = useQueryClient();
  const members = useQuery({
    queryKey: membersQueryKey(team.id),
    queryFn: () => listTeamMembers(team.id),
  });
  const [acting, setActing] = useState<TeamMemberEntry | null>(null);
  // The member sheet hands off to the remove confirm and back (`useSheetHandoff`).
  const sheets = useSheetHandoff<'member' | 'remove'>();

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: membersQueryKey(team.id) });
    await queryClient.invalidateQueries({ queryKey: teamsQueryKey });
  };

  const role = useMutation({
    mutationFn: (next: 'admin' | 'member') =>
      changeTeamMemberRole(team.id, acting?.id ?? '', { role: next }),
    onSuccess: async ({ member }) => {
      await refresh();
      setActing(member);
    },
  });

  const remove = useMutation({
    mutationFn: () => removeTeamMember(team.id, acting?.id ?? ''),
    onSuccess: async () => {
      await refresh();
      sheets.setOpen(null);
      setActing(null);
    },
  });

  const nameOf = (member: TeamMemberEntry) =>
    member.name?.trim() || member.email || t('web.team.unnamed');
  const actionable = (member: TeamMemberEntry) =>
    !member.isSelf &&
    ((canChangeRoles(team.role) && member.role !== 'owner') ||
      canRemove(team.role, member.role, member.isSelf));

  if (members.isPending) return <ActivityIndicator className="text-muted-foreground" />;
  if (members.isError) {
    return (
      <View className="gap-2">
        <InlineNotice tone="error" message={t('web.team.loadFailed')} />
        <GhostButton label={t('web.team.retry')} onPress={() => void members.refetch()} />
      </View>
    );
  }

  return (
    <>
      <View className="rounded-lg border border-border">
        {members.data.members.map((member, index, all) => {
          const canAct = actionable(member);
          return (
            <Pressable
              key={member.id}
              onPress={
                canAct
                  ? () => {
                      role.reset();
                      remove.reset();
                      setActing(member);
                      sheets.setOpen('member');
                    }
                  : undefined
              }
              disabled={!canAct}
              accessibilityRole={canAct ? 'button' : 'text'}
              className={cn(
                'min-h-16 flex-row items-center gap-4 px-4 py-2',
                canAct ? 'active:bg-muted' : 'active:bg-transparent',
                index < all.length - 1 && 'border-b border-border',
              )}
            >
              <AccountAvatar
                name={member.name}
                email={member.email ?? nameOf(member)}
                avatarUrl={member.avatarUrl}
                size={40}
              />
              <View className="flex-1 gap-1">
                <Text className="text-base font-medium" numberOfLines={1}>
                  {nameOf(member)}
                  {member.isSelf ? (
                    <Text className="text-base text-muted-foreground">
                      {` (${t('web.team.you')})`}
                    </Text>
                  ) : null}
                </Text>
                {member.email && member.name?.trim() ? (
                  <Text className="text-sm text-prose" numberOfLines={1}>
                    {member.email}
                  </Text>
                ) : null}
              </View>
              <Text className="text-sm text-muted-foreground">{t(ROLE_KEY[member.role])}</Text>
            </Pressable>
          );
        })}
      </View>

      <BottomSheet
        visible={acting !== null && sheets.open === 'member'}
        title={acting ? nameOf(acting) : ''}
        closeLabel={t('web.team.cancel')}
        onClose={() => {
          sheets.setOpen(null);
          setActing(null);
        }}
        onDismiss={sheets.onDismiss}
      >
        {acting && canChangeRoles(team.role) && acting.role !== 'owner' ? (
          <View className="gap-2">
            <Text className="text-sm font-medium">{t('web.team.roleLabel')}</Text>
            <ToggleGroup
              type="single"
              value={acting.role}
              disabled={role.isPending}
              accessibilityLabel={t('web.team.roleLabel')}
              onValueChange={(value) => {
                if ((value === 'admin' || value === 'member') && value !== acting.role) {
                  role.mutate(value);
                }
              }}
            >
              {(['member', 'admin'] as const).map((value) => (
                <ToggleGroupItem key={value} value={value} accessibilityLabel={t(ROLE_KEY[value])}>
                  <Text>{t(ROLE_KEY[value])}</Text>
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
            {role.isError ? (
              <InlineNotice tone="error" message={t(refusalKey(role.error))} />
            ) : null}
          </View>
        ) : null}
        {acting && canRemove(team.role, acting.role, acting.isSelf) ? (
          <GhostButton
            destructive
            label={t('web.team.remove')}
            onPress={() => sheets.handOff('remove')}
          />
        ) : null}
      </BottomSheet>

      <ConfirmSheet
        visible={sheets.open === 'remove' && acting !== null}
        title={acting ? t('web.team.removeConfirmTitle', { name: nameOf(acting) }) : ''}
        message={t('web.team.removeConfirmBody')}
        confirmLabel={t('web.team.remove')}
        cancelLabel={t('web.team.cancel')}
        busy={remove.isPending}
        error={remove.isError ? t(refusalKey(remove.error)) : null}
        onConfirm={() => remove.mutate()}
        onCancel={() => sheets.handOff('member')}
        onDismiss={sheets.onDismiss}
      />
    </>
  );
}
