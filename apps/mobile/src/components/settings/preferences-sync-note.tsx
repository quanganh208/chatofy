/**
 * One quiet line under a page's settings — web's `PreferencesSyncNote`: they follow
 * the account, and whether the last change has reached it.
 *
 * Inline, never a toast: it describes a state that holds while true. "Saved" appears
 * only once something was saved since the page opened. A failed save keeps retrying
 * on its own, so the line says so rather than asking for a press; a refused one was
 * turned down for good and the saved settings are back, so it holds until the next
 * change.
 */

import { useState } from 'react';
import { View } from 'react-native';
import { Cloud, CloudAlert } from 'lucide-react-native';
import type { MessageKey } from '@chatofy/i18n';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { useT } from '@/i18n/locale-provider';
import { cn } from '@/lib/utils';
import { useAccountPreferences } from '@/preferences/account-preferences';

export function PreferencesSyncNote() {
  const t = useT();
  const { status, loaded } = useAccountPreferences();
  // Derived during render, not in an effect: "a save happened while this was shown".
  const [sawSave, setSawSave] = useState(false);
  if (status === 'saving' && !sawSave) setSawSave(true);

  if (!loaded) return null;
  const failed = status === 'error' || status === 'refused';
  const state: MessageKey | null =
    status === 'saving'
      ? 'common.preferences.saving'
      : status === 'refused'
        ? 'common.preferences.saveRefused'
        : status === 'error'
          ? 'common.preferences.saveRetrying'
          : sawSave
            ? 'common.preferences.saved'
            : null;

  return (
    <View
      role="status"
      accessibilityLiveRegion="polite"
      className="flex-row items-start gap-2 px-1"
    >
      <Icon
        as={failed ? CloudAlert : Cloud}
        size={14}
        className={cn('mt-1', failed ? 'text-live' : 'text-muted-foreground')}
      />
      <Text className="flex-1 text-sm text-muted-foreground">
        {t('common.preferences.syncNote')}
        {state ? (
          <>
            {' · '}
            <Text className={cn('text-sm', failed ? 'text-live' : 'text-muted-foreground')}>
              {t(state)}
            </Text>
          </>
        ) : null}
      </Text>
    </View>
  );
}
