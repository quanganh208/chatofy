/**
 * History's states other than rows, each a region on the page ground as web draws
 * them: the first load in the geometry of the list it becomes, "nothing matched"
 * under the field still being typed in, and never having had a conversation.
 */

import { View } from 'react-native';
import { MessagesSquare, SearchX } from 'lucide-react-native';
import { Icon } from '@/components/ui/icon';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { useT } from '@/i18n/locale-provider';
import { GhostButton } from '@/ui/components/ghost-button';

/**
 * Two day groups of three rows, so the first paint and the loaded paint are the same
 * shape and nothing jumps. The sentence is still said to a screen reader.
 */
export function HistoryListLoading() {
  const t = useT();
  return (
    <View
      accessible
      accessibilityLabel={t('web.history.loading')}
      accessibilityLiveRegion="polite"
      className="gap-1"
    >
      {[0, 1].map((group) => (
        <View key={group} className="pt-6">
          <Skeleton className="mb-2 h-3 w-20" />
          {[0, 1, 2].map((row) => (
            <View key={row} className="gap-2 border-b border-border py-2">
              <View className="flex-row items-center gap-4">
                <Skeleton className="h-4 flex-1" />
                <Skeleton className="h-3 w-12" />
              </View>
              <Skeleton className="h-3 w-full" />
              <Skeleton className="h-3 w-40" />
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

/** "Nothing matched", with the one way back that needs no editing. */
export function HistoryListNoMatch({ onClearSearch }: { onClearSearch: () => void }) {
  const t = useT();
  return (
    <View className="mt-4 flex-row flex-wrap items-center gap-4 border-y border-border py-2">
      <Icon as={SearchX} size={18} className="text-muted-foreground" />
      <Text className="flex-1 text-base text-muted-foreground">
        {t('web.history.searchNoResults')}
      </Text>
      <GhostButton variant="link" label={t('web.history.clearSearch')} onPress={onClearSearch} />
    </View>
  );
}

/** Never having had a conversation: the whole page, and where history is explained. */
export function HistoryListEmpty() {
  const t = useT();
  return (
    <View className="items-center gap-4 px-6 pt-8">
      <Icon as={MessagesSquare} size={64} strokeWidth={1.25} className="text-border-strong" />
      <Text className="text-center text-base font-semibold">{t('web.history.empty')}</Text>
      <Text className="text-center text-base text-prose">{t('web.history.emptyBody')}</Text>
    </View>
  );
}
