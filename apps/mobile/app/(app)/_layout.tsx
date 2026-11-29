/**
 * The signed-in app: five tabs, in the order a reader reaches for them.
 *
 * - Home starts every task in one tap and shows what was done last.
 * - Translate and Meetings are the two ways a conversation happens.
 * - Library is web's sidebar group of the same name: History now, Glossary next.
 * - More is web's phone tab of the same name: the account and Settings.
 *
 * The selected tab is marked by weight and ink, never by an accent fill — a tab bar
 * is navigation, and the accent is for the one action a screen offers. Switching tab
 * gives a light selection tick. A screen that needs the whole height hides the bar
 * with `useImmersiveChrome`.
 */

import { useEffect } from 'react';
import type { ColorValue } from 'react-native';
import { Tabs, useGlobalSearchParams, usePathname, useRouter, type Href } from 'expo-router';
import { Ellipsis, House, Library, Mic, Video, type LucideIcon } from 'lucide-react-native';
import type { MessageKey } from '@chatofy/i18n';
import { Text } from '@/components/ui/text';
import { appGuardRedirect } from '@/auth/route-guard';
import { selectionTick } from '@/native/optional-native';
import { useT } from '@/i18n/locale-provider';
import { useAuth } from '@/providers/auth-provider';
import { useTheme } from '@/providers/theme-provider';
import { tabBarAppearance } from '@/ui/navigation-colors';
import { ImmersiveChromeContext, useImmersiveChromeState } from '@/navigation/use-immersive-chrome';

/** A tabBarIcon render fn from a lucide glyph, the icon set web draws too. */
function tabIcon(Glyph: LucideIcon) {
  const TabIcon = ({ color, focused }: { color: ColorValue; focused: boolean }) => (
    // Always a palette string here; lucide's prop type is only the string half.
    <Glyph color={color as string} size={24} strokeWidth={focused ? 2.25 : 1.75} />
  );
  TabIcon.displayName = `TabIcon(${Glyph.displayName ?? 'icon'})`;
  return TabIcon;
}

/** The label under a tab icon, bolder while selected. */
function tabLabel(text: string) {
  const TabLabel = ({ color, focused }: { color: ColorValue; focused: boolean }) => (
    <Text
      className={focused ? 'text-xs font-semibold' : 'text-xs font-medium'}
      style={{ color }}
      numberOfLines={1}
    >
      {text}
    </Text>
  );
  TabLabel.displayName = `TabLabel(${text})`;
  return TabLabel;
}

const TABS: { name: string; label: MessageKey; icon: LucideIcon; ownHeader?: boolean }[] = [
  { name: 'home', label: 'mobile.nav.home', icon: House, ownHeader: true },
  { name: 'translate', label: 'common.nav.translate', icon: Mic },
  { name: 'conference', label: 'common.nav.meetings', icon: Video },
  // The history stack draws its own headers (list, then a conversation).
  { name: 'history', label: 'web.chrome.navGroupLibrary', icon: Library, ownHeader: true },
  // The More stack draws its own headers (the hub, then each settings page).
  { name: 'settings', label: 'web.chrome.tabMore', icon: Ellipsis, ownHeader: true },
];

export default function AppLayout() {
  const router = useRouter();
  const pathname = usePathname();
  const { session, isLoading } = useAuth();
  const { scheme } = useTheme();
  const t = useT();
  const bar = tabBarAppearance(scheme);
  const hiddenBar = tabBarAppearance(scheme, true).style;
  const immersive = useImmersiveChromeState();

  // An effect rather than `<Redirect>`: swapping the tab navigator out from
  // under a mounted tab crashes Fabric ("addViewAt: View already has a parent").
  // This also covers a sign-out, or a refresh the API refuses, while a screen is open.
  // An invite link names its token in the query; it must survive the trip to sign-in.
  const params = useGlobalSearchParams<{ token?: string }>();
  const search =
    pathname === '/invite' && typeof params.token === 'string'
      ? `token=${encodeURIComponent(params.token)}`
      : undefined;
  const redirect = appGuardRedirect({
    isLoading,
    signedIn: session !== null,
    pathname,
    ...(search ? { search } : {}),
  });
  useEffect(() => {
    if (redirect) router.replace(redirect as Href);
  }, [redirect, router]);

  return (
    <ImmersiveChromeContext value={immersive}>
      <Tabs
        screenOptions={({ route }) => ({
          tabBarActiveTintColor: bar.activeTint,
          tabBarInactiveTintColor: bar.inactiveTint,
          // A running conversation or a meeting room hides the bar on its own tab only.
          tabBarStyle: immersive.hidden.has(route.name) ? hiddenBar : bar.style,
          headerShadowVisible: false,
          headerTitleAlign: 'left',
        })}
        screenListeners={{
          tabPress: selectionTick,
        }}
      >
        {TABS.map((tab) => (
          <Tabs.Screen
            key={tab.name}
            name={tab.name}
            options={{
              title: t(tab.label),
              headerShown: !tab.ownHeader,
              tabBarIcon: tabIcon(tab.icon),
              tabBarLabel: tabLabel(t(tab.label)),
            }}
          />
        ))}
        {/* Opened from an invite link, never from the bar. */}
        <Tabs.Screen name="invite" options={{ href: null, headerShown: false }} />
      </Tabs>
    </ImmersiveChromeContext>
  );
}
