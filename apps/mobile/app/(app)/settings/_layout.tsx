/**
 * The More tab's stack: the hub draws its own large title; each page it opens gets a
 * plain bar with Back and the page's name, in the order web's Settings dialog lists
 * its tabs. Colours and type come from the navigation theme.
 */

import { Stack } from 'expo-router';
import { useT } from '@/i18n/locale-provider';

export default function MoreLayout() {
  const t = useT();
  return (
    <Stack screenOptions={{ headerShadowVisible: false, headerBackButtonDisplayMode: 'minimal' }}>
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="general" options={{ title: t('web.settings.general') }} />
      <Stack.Screen name="translation" options={{ title: t('web.settings.translation') }} />
      <Stack.Screen name="ai-context/index" options={{ title: t('web.preferences.aiContext') }} />
      <Stack.Screen name="ai-context/[contextId]" options={{ title: '' }} />
      <Stack.Screen name="team/index" options={{ title: t('web.settings.team') }} />
      <Stack.Screen name="team/[teamId]" options={{ title: '' }} />
      <Stack.Screen name="account" options={{ title: t('web.settings.account') }} />
      <Stack.Screen name="billing" options={{ title: t('web.settings.billing') }} />
    </Stack>
  );
}
