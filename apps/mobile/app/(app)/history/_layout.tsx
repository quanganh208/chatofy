/**
 * The Library tab's stack. Its two shelves (History, Glossaries) draw their own large
 * title and the shelf switch, so they hide the bar; a conversation or a glossary opened
 * from them gets a plain bar with Back. Colours and type come from the navigation theme.
 */

import { Stack } from 'expo-router';

export default function LibraryLayout() {
  return (
    <Stack screenOptions={{ headerShadowVisible: false, headerBackButtonDisplayMode: 'minimal' }}>
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="glossary/index" options={{ headerShown: false, animation: 'none' }} />
      <Stack.Screen name="glossary/[glossaryId]" options={{ title: '' }} />
      <Stack.Screen name="[conversationId]" options={{ title: '' }} />
    </Stack>
  );
}
