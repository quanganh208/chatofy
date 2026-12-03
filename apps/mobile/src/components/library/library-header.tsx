/**
 * The Library tab's large title and its two shelves — History and Glossaries — as a
 * segmented control, the phone's form of web's "Library" group in the sidebar.
 *
 * Switching replaces the screen rather than pushing it, so Back leaves the tab
 * instead of stepping between the two shelves.
 */

import { View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { WorkspaceSwitcher } from '@/components/teams/workspace-switcher';
import { Text } from '@/components/ui/text';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useT } from '@/i18n/locale-provider';
import { selectionTick } from '@/native/optional-native';

type Shelf = 'history' | 'glossary';

const ROUTE: Record<Shelf, Href> = {
  history: '/history' as Href,
  glossary: '/history/glossary' as Href,
};

const LABEL = {
  history: 'web.chrome.navHistory',
  glossary: 'web.chrome.navGlossary',
} as const;

export function LibraryHeader({ current }: { current: Shelf }) {
  const t = useT();
  const router = useRouter();
  return (
    <View className="gap-4">
      <Text accessibilityRole="header" className="text-xl font-semibold">
        {t('web.chrome.navGroupLibrary')}
      </Text>
      <WorkspaceSwitcher />
      <ToggleGroup
        type="single"
        value={current}
        accessibilityLabel={t('web.chrome.navGroupLibrary')}
        onValueChange={(value) => {
          if ((value === 'history' || value === 'glossary') && value !== current) {
            selectionTick();
            router.replace(ROUTE[value]);
          }
        }}
      >
        {(['history', 'glossary'] as const).map((shelf) => (
          <ToggleGroupItem key={shelf} value={shelf} accessibilityLabel={t(LABEL[shelf])}>
            <Text>{t(LABEL[shelf])}</Text>
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </View>
  );
}
