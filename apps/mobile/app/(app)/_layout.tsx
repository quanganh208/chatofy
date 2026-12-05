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

import type { ColorValue } from 'react-native';
import { Tabs, useSegments } from 'expo-router';
import { Ellipsis, House, Library, Mic, Video, type LucideIcon } from 'lucide-react-native';
import type { MessageKey } from '@chatofy/i18n';
import { Text } from '@/components/ui/text';
import { tabsGuardOwnsRoute } from '@/auth/route-guard';
import { useSignedInGuard } from '@/auth/use-signed-in-guard';
import { selectionTick } from '@/native/optional-native';
import { useT } from '@/i18n/locale-provider';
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

/**
 * The label under a tab icon, bolder while selected. Its words arrive as `children`
 * (the tab's translated `title`), never captured in a closure: React Navigation calls
 * this as a plain function inside its tab item, so the React Compiler's cache here
 * belongs to that item and tracks only the arguments. Words held in a closure were
 * not among them, and the bar kept the first interface language.
 */
function TabLabel({
  color,
  focused,
  children,
}: {
  color: ColorValue;
  focused: boolean;
  children: string;
}) {
  return (
    <Text
      className={focused ? 'text-xs font-semibold' : 'text-xs font-medium'}
      style={{ color }}
      numberOfLines={1}
    >
      {children}
    </Text>
  );
}

const TABS: { name: string; label: MessageKey; icon: LucideIcon; ownHeader?: boolean }[] = [
  { name: 'home', label: 'mobile.nav.home', icon: House, ownHeader: true },
  { name: 'translate', label: 'common.nav.translate', icon: Mic },
  // The lobby draws its own title and the room its own top bar; a tab header above
  // the room was the blank band over the call.
  { name: 'conference', label: 'common.nav.meetings', icon: Video, ownHeader: true },
  // The history stack draws its own headers (list, then a conversation).
  { name: 'history', label: 'web.chrome.navGroupLibrary', icon: Library, ownHeader: true },
  // The More stack draws its own headers (the hub, then each settings page).
  { name: 'settings', label: 'web.chrome.tabMore', icon: Ellipsis, ownHeader: true },
];
const TAB_BY_NAME = new Map(TABS.map((tab) => [tab.name, tab]));
// Built once, so an icon is not remounted on every render of the bar.
const TAB_ICONS = new Map(TABS.map((tab) => [tab.name, tabIcon(tab.icon)]));

export default function AppLayout() {
  const { scheme } = useTheme();
  const t = useT();
  const bar = tabBarAppearance(scheme);
  const hiddenBar = tabBarAppearance(scheme, true).style;
  const immersive = useImmersiveChromeState();

  // A signed-out reader is sent to sign-in; the tabs stay mounted until they are gone.
  // Under a pushed invite the invite's own guard answers, keeping its token.
  const segments = useSegments();
  useSignedInGuard(undefined, tabsGuardOwnsRoute(segments));

  return (
    <ImmersiveChromeContext value={immersive}>
      <Tabs
        // Titles and labels live here, not on each `Tabs.Screen`: the navigator calls
        // this on every render, so a new interface language reaches the bar at once,
        // where a screen's own `options` kept the language the tab was first drawn in.
        screenOptions={({ route }) => {
          const tab = TAB_BY_NAME.get(route.name);
          return {
            ...(tab
              ? {
                  title: t(tab.label),
                  headerShown: !tab.ownHeader,
                  tabBarIcon: TAB_ICONS.get(tab.name),
                  tabBarLabel: TabLabel,
                }
              : {}),
            tabBarActiveTintColor: bar.activeTint,
            tabBarInactiveTintColor: bar.inactiveTint,
            // A running conversation or a meeting room hides the bar on its own tab only.
            tabBarStyle: immersive.hidden.has(route.name) ? hiddenBar : bar.style,
            headerShadowVisible: false,
            headerTitleAlign: 'left',
          };
        }}
        screenListeners={{
          tabPress: selectionTick,
        }}
      >
        {TABS.map((tab) => (
          <Tabs.Screen key={tab.name} name={tab.name} />
        ))}
      </Tabs>
    </ImmersiveChromeContext>
  );
}
