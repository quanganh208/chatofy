/**
 * The workspace in use, as a quiet pill — Personal, or the team's name — that opens a
 * sheet to switch: Personal first, then each team with the reader's role, then a way
 * to manage teams. Drawn only for someone in at least one team; with none there is
 * nothing to switch between, and More › Team is where one is made.
 */

import { useState } from 'react';
import { Pressable } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { ChevronDown, Settings2, UserRound, Users } from 'lucide-react-native';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { useT } from '@/i18n/locale-provider';
import { selectionTick } from '@/native/optional-native';
import { ROLE_KEY } from '@/teams/team-copy';
import { useWorkspace } from '@/teams/workspace-provider';
import { BottomSheet } from '@/ui/components/bottom-sheet';
import { ListRow } from '@/ui/components/list-row';

export function WorkspaceSwitcher() {
  const t = useT();
  const router = useRouter();
  const { team, teams, select } = useWorkspace();
  const [open, setOpen] = useState(false);
  if (teams.length === 0) return null;
  const name = team?.name ?? t('web.workspace.personal');

  const choose = (teamId: string | null) => {
    if (teamId !== (team?.id ?? null)) selectionTick();
    select(teamId);
    setOpen(false);
  };

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={t('web.workspace.current', { name })}
        className="min-h-10 flex-row items-center gap-2 self-start rounded-full border border-border px-4 active:bg-muted"
      >
        <Icon as={team ? Users : UserRound} size={16} className="text-muted-foreground" />
        <Text className="text-sm font-medium" numberOfLines={1}>
          {name}
        </Text>
        <Icon as={ChevronDown} size={16} className="text-muted-foreground" />
      </Pressable>

      <BottomSheet
        visible={open}
        title={t('web.workspace.switchTo')}
        closeLabel={t('web.history.cancel')}
        onClose={() => setOpen(false)}
      >
        <ListRow
          title={t('web.workspace.personal')}
          selected={team === null}
          onPress={() => choose(null)}
        />
        {teams.map((entry) => (
          <ListRow
            key={entry.id}
            title={entry.name}
            subtitle={t('web.workspace.teamSubline', { role: t(ROLE_KEY[entry.role]) })}
            selected={entry.id === team?.id}
            onPress={() => choose(entry.id)}
          />
        ))}
        <Pressable
          onPress={() => {
            setOpen(false);
            router.push('/settings/team' as Href);
          }}
          accessibilityRole="button"
          className="min-h-12 flex-row items-center gap-4 rounded-md px-2 active:bg-muted"
        >
          <Icon as={Settings2} className="text-foreground" />
          <Text className="text-base">{t('web.workspace.manageTeams')}</Text>
        </Pressable>
      </BottomSheet>
    </>
  );
}
