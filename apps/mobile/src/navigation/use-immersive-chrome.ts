/**
 * Takes the tab bar away while `active`, and gives it back after.
 *
 * Web's `useImmersiveChrome(true)` hides its tab bar while a conversation runs and
 * in a meeting room; this is the same rule on the phone, where the bar would
 * otherwise sit under the microphone button or over the video.
 *
 * A tab's options belong to the screen that sits directly in the tab navigator. That
 * is the calling screen for a tab itself (Translate), and the stack that holds it
 * for a screen deeper down (a meeting room), so it walks up until the state it reads
 * is the tab navigator's. `useNavigation` comes from expo-router, which vendors React
 * Navigation: one imported from `@react-navigation/*` reaches no navigator here.
 */

import { useEffect } from 'react';
import { useNavigation } from 'expo-router';
import type { NavigationProp, ParamListBase } from 'expo-router/react-navigation';
import { useTheme } from '@/providers/theme-provider';
import { tabBarAppearance } from '@/ui/navigation-colors';

type Navigation = NavigationProp<ParamListBase>;

function tabScreenOf(navigation: Navigation): Navigation | null {
  let current: Navigation | undefined = navigation;
  while (current) {
    if (current.getState()?.type === 'tab') return current;
    current = current.getParent();
  }
  return null;
}

export function useImmersiveChrome(active: boolean): void {
  const navigation = useNavigation<Navigation>();
  const { scheme } = useTheme();

  useEffect(() => {
    const tabScreen = tabScreenOf(navigation);
    if (!tabScreen) return;
    tabScreen.setOptions({ tabBarStyle: tabBarAppearance(scheme, active).style });
    return () => tabScreen.setOptions({ tabBarStyle: tabBarAppearance(scheme, false).style });
  }, [navigation, scheme, active]);
}
