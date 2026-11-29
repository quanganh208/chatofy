/**
 * The More tab's stack: the hub draws its own large title; each page it opens gets a
 * plain bar with Back and the page's name, in the order web's Settings dialog lists
 * its tabs. Colours and type come from the navigation theme.
 */

import { Stack } from 'expo-router';
import type { MessageKey } from '@chatofy/i18n';
import { useT } from '@/i18n/locale-provider';

/**
 * Each page's bar title. Read in `screenOptions`, which the navigator calls on every
 * render, so the titles follow a change of interface language at once.
 */
const TITLES: Record<string, MessageKey> = {
  general: 'web.settings.general',
  translation: 'web.settings.translation',
  'ai-context/index': 'web.preferences.aiContext',
  'team/index': 'web.settings.team',
  account: 'web.settings.account',
  billing: 'web.settings.billing',
};

export default function MoreLayout() {
  const t = useT();
  return (
    <Stack
      screenOptions={({ route }) => {
        const title = TITLES[route.name];
        return {
          headerShadowVisible: false,
          headerBackButtonDisplayMode: 'minimal',
          ...(title ? { title: t(title) } : {}),
        };
      }}
    >
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="general" />
      <Stack.Screen name="translation" />
      <Stack.Screen name="ai-context/index" />
      <Stack.Screen name="ai-context/[contextId]" options={{ title: '' }} />
      <Stack.Screen name="team/index" />
      <Stack.Screen name="team/[teamId]" options={{ title: '' }} />
      <Stack.Screen name="account" />
      <Stack.Screen name="billing" />
    </Stack>
  );
}
