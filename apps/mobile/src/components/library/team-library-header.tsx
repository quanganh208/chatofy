/**
 * The line that says a library is a team's — web's `TeamLibraryHeader`: the team's
 * tile, a label ("Team glossaries"), and one muted line on who shares it and what the
 * reader may change. A readout on the page ground: no card, no accent.
 *
 * The edit clause follows the API's rule: an owner or admin edits every team row, a
 * member only the rows they made.
 */

import { View } from 'react-native';
import type { TeamSummary } from '@chatofy/types';
import { Text } from '@/components/ui/text';
import { useT } from '@/i18n/locale-provider';

export function TeamLibraryHeader({ team, label }: { team: TeamSummary; label?: string }) {
  const t = useT();
  const shared =
    team.memberCount > 1
      ? t('web.workspace.sharedWith', { count: team.memberCount, name: team.name })
      : t('web.workspace.sharedWithOnlyYou', { name: team.name });
  const edits = t(team.role === 'member' ? 'web.workspace.editOwn' : 'web.workspace.editAll');
  // `Array.from` keeps a precomposed Vietnamese letter whole.
  const letter = (Array.from(team.name.trim())[0] ?? '?').toLocaleUpperCase();

  return (
    <View className="flex-row items-center gap-4">
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        className="h-8 w-8 items-center justify-center rounded-md bg-muted"
      >
        <Text className="text-sm font-semibold">{letter}</Text>
      </View>
      <View className="flex-1">
        {label ? (
          <Text accessibilityRole="header" className="text-base font-medium">
            {label}
          </Text>
        ) : null}
        <Text className="text-sm text-muted-foreground">{`${shared} · ${edits}`}</Text>
      </View>
    </View>
  );
}
